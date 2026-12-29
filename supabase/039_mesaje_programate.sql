-- 039: mesaje programate în chat. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- • Mesajul ajunge aici deja criptat pe telefon; serverul îl păstrează închis și îl pune în chat la ora aleasă (la minut).
-- • Până atunci îl vede și îl poate șterge doar cine l-a scris. Doar text, fără fișiere; maxim 50 de persoană.
-- • La trimitere se verifică din nou dreptul la canal: cine a ieșit din cor sau și-a schimbat vocea nu mai trimite acolo.

create extension if not exists pg_cron;

create table if not exists public.scheduled_messages (
  id uuid primary key,
  choir_id uuid not null references public.choirs(id) on delete cascade,
  channel text not null check (channel in ('cor', 'S', 'A', 'T', 'B')),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (length(body) between 20 and 16000),
  enc int not null,
  send_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (choir_id, enc) references public.chat_epochs(choir_id, epoch) on delete cascade
);
create index if not exists scheduled_messages_at on public.scheduled_messages(send_at);
alter table public.scheduled_messages enable row level security;
revoke all on public.scheduled_messages from public, anon, authenticated;
grant select, delete on public.scheduled_messages to authenticated;
grant insert (id, choir_id, channel, body, enc, send_at) on public.scheduled_messages to authenticated;
grant all on public.scheduled_messages to service_role;

drop policy if exists sm_read on public.scheduled_messages;
create policy sm_read on public.scheduled_messages for select to authenticated using (user_id = auth.uid() and mfa_ok());
drop policy if exists sm_delete on public.scheduled_messages;
create policy sm_delete on public.scheduled_messages for delete to authenticated using (user_id = auth.uid() and mfa_ok());
drop policy if exists sm_insert on public.scheduled_messages;
create policy sm_insert on public.scheduled_messages for insert to authenticated
  with check (user_id = auth.uid() and can_chat(choir_id, channel));

create or replace function public.trg_scheduled_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.send_at < now() or new.send_at > now() + interval '1 year' then raise exception 'Alege o oră din viitor'; end if;
  if (select count(*) from scheduled_messages where user_id = auth.uid()) >= 50 then raise exception 'Ai deja 50 de mesaje programate'; end if;
  return new;
end $$;
drop trigger if exists scheduled_check on public.scheduled_messages;
create trigger scheduled_check before insert on public.scheduled_messages for each row execute function trg_scheduled_check();

-- Rulează în fiecare minut. Numele, limita pe minut și notificarea le pun regulile obișnuite ale chatului, ca pentru autor.
create or replace function public.trg_send_scheduled() returns void
language plpgsql security definer set search_path = public as $$
declare r scheduled_messages; begin
  for r in select * from scheduled_messages where send_at <= now() order by send_at limit 200 for update skip locked loop
    begin
      if exists (select 1 from members where choir_id = r.choir_id and user_id = r.user_id and status = 'activ'
                   and (r.channel = 'cor' or voice = r.channel or role in ('admin', 'dirijor')))
         or exists (select 1 from app_admins where user_id = r.user_id) then
        perform set_config('request.jwt.claims', json_build_object('sub', r.user_id, 'role', 'authenticated')::text, true);
        perform set_config('request.jwt.claim.sub', r.user_id::text, true);
        insert into messages (id, choir_id, channel, user_id, body, enc, has_text)
          values (r.id, r.choir_id, r.channel, r.user_id, r.body, r.enc, true);
      end if;
      delete from scheduled_messages where id = r.id;
    exception when others then
      -- rămâne pentru minutul următor; după o zi se renunță
      raise warning 'mesaj programat: %', sqlerrm;
      if r.send_at < now() - interval '1 day' then delete from scheduled_messages where id = r.id; end if;
    end;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
revoke execute on function public.trg_scheduled_check(), public.trg_send_scheduled() from public, anon, authenticated;

select cron.schedule('chat-programate', '* * * * *', 'select public.trg_send_scheduled()');
