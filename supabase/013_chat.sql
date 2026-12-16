-- 013: chat în aplicație. Un canal pentru tot corul („cor”) și câte unul pe voce (S, A, T, B).
-- Coriștii văd canalul corului și pe al vocii lor; dirijorii le văd pe toate și pot șterge orice mesaj.
-- Mesaj nou → notificare push celor din canal. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  choir_id uuid not null references public.choirs(id) on delete cascade,
  channel text not null check (channel in ('cor', 'S', 'A', 'T', 'B')),
  user_id uuid references auth.users(id) on delete set null default auth.uid(),
  name text not null default '',
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_choir on public.messages(choir_id, channel, created_at desc);
alter table public.messages enable row level security;
alter table public.messages replica identity full;
revoke all on public.messages from anon;
grant select, insert, delete on public.messages to authenticated;
grant all on public.messages to service_role;

-- Cine vede un canal
create or replace function public.can_chat(c uuid, ch text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_member(c) and (ch = 'cor' or is_leader(c) or ch = my_voice(c))
$$;
revoke execute on function public.can_chat(uuid, text) from public, anon;
grant execute on function public.can_chat(uuid, text) to authenticated;

drop policy if exists msg_read on public.messages;
create policy msg_read on public.messages for select to authenticated using (can_chat(choir_id, channel));
drop policy if exists msg_insert on public.messages;
create policy msg_insert on public.messages for insert to authenticated
  with check (user_id = auth.uid() and can_chat(choir_id, channel));
drop policy if exists msg_delete on public.messages;
create policy msg_delete on public.messages for delete to authenticated
  using (user_id = auth.uid() or is_leader(choir_id));

-- Numele autorului îl pune baza de date (nu se poate falsifica)
create or replace function public.trg_message_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.body := trim(new.body);
  new.name := coalesce((select name from members where choir_id = new.choir_id and user_id = auth.uid()),
                       (select name from members where user_id = auth.uid() limit 1), 'Administrator');
  return new;
end $$;
revoke execute on function public.trg_message_name() from public, anon, authenticated;
drop trigger if exists message_name on public.messages;
create trigger message_name before insert on public.messages for each row execute function trg_message_name();

-- Notificare push la mesaj nou (celor din canal, fără autor)
create or replace function public.trg_message_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare purl text; psecret text; ids jsonb; cname text;
begin
  select value into purl from app_secrets where key = 'push_url';
  select value into psecret from app_secrets where key = 'push_secret';
  if purl is null then return new; end if;
  select coalesce(jsonb_agg(distinct m.user_id), '[]'::jsonb) into ids
    from members m join push_subscriptions p on p.user_id = m.user_id
    where m.choir_id = new.choir_id and m.status = 'activ' and m.user_id is distinct from new.user_id
      and (new.channel = 'cor' or m.voice = new.channel or m.role in ('admin', 'dirijor'));
  if jsonb_array_length(ids) = 0 then return new; end if;
  select name into cname from choirs where id = new.choir_id;
  perform net.http_post(url := purl,
    body := jsonb_build_object('user_ids', ids,
      'title', '💬 ' || new.name || case when new.channel = 'cor' then '' else ' (' || new.channel || ')' end,
      'body', left(new.body, 140), 'url', '#/chat/' || new.channel),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', psecret));
  return new;
exception when others then
  raise warning 'chat push: %', sqlerrm;
  return new;
end $$;
revoke execute on function public.trg_message_push() from public, anon, authenticated;
drop trigger if exists message_push on public.messages;
create trigger message_push after insert on public.messages for each row execute function trg_message_push();

-- Mesaje în timp real
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
