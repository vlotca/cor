-- 032: chat criptat de la un capăt la altul. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- Rularea NU criptează nimic: chatul merge ca înainte până când administratorul general apasă „Criptează chatul” în Admin.
-- • Fiecare om are o pereche de chei. Cea privată ajunge aici doar închisă cu codul lui de recuperare (server-ul nu îl vede).
-- • Fiecare cor are o cheie de chat, cu versiuni (epoch). Aici stă doar închisă, câte o copie pentru fiecare om.
-- • Rămân vizibile: cine a scris, când, în ce canal, tipul și mărimea fișierului. Textul, numele și conținutul fișierelor nu.

create table if not exists public.chat_identity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pub text not null check (length(pub) between 80 and 200),
  box text not null check (length(box) between 50 and 2000),
  saved text check (saved in ('drive', 'cod')),
  created_at timestamptz not null default now()
);
create table if not exists public.chat_epochs (
  choir_id uuid not null references public.choirs(id) on delete cascade,
  epoch int not null check (epoch >= 1),
  chk text not null check (length(chk) <= 200),
  stale boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (choir_id, epoch)
);
create table if not exists public.chat_keys (
  choir_id uuid not null,
  epoch int not null,
  user_id uuid not null references public.chat_identity(user_id) on delete cascade,
  wrapped text not null check (length(wrapped) <= 500),
  primary key (choir_id, epoch, user_id),
  foreign key (choir_id, epoch) references public.chat_epochs(choir_id, epoch) on delete cascade
);
alter table public.chat_identity enable row level security;
alter table public.chat_epochs enable row level security;
alter table public.chat_keys enable row level security;
revoke all on public.chat_identity, public.chat_epochs, public.chat_keys from anon, authenticated;
grant select on public.chat_identity, public.chat_epochs, public.chat_keys to authenticated;
grant update (saved) on public.chat_identity to authenticated;
grant delete on public.chat_keys to authenticated;
grant all on public.chat_identity, public.chat_epochs, public.chat_keys to service_role;

drop policy if exists ci_read on public.chat_identity;
create policy ci_read on public.chat_identity for select to authenticated using (user_id = auth.uid() and mfa_ok());
drop policy if exists ci_saved on public.chat_identity;
create policy ci_saved on public.chat_identity for update to authenticated using (user_id = auth.uid() and mfa_ok()) with check (user_id = auth.uid());
drop policy if exists ce_read on public.chat_epochs;
create policy ce_read on public.chat_epochs for select to authenticated using (is_member(choir_id));
drop policy if exists ck_read on public.chat_keys;
create policy ck_read on public.chat_keys for select to authenticated using (user_id = auth.uid() and is_member(choir_id));
drop policy if exists ck_drop on public.chat_keys;
create policy ck_drop on public.chat_keys for delete to authenticated using (user_id = auth.uid());

-- Cine are dreptul la cheia unui cor: membrii activi și administratorul general
create or replace function public.trg_chat_can(c uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where choir_id = c and user_id = u and status = 'activ')
      or exists (select 1 from app_admins where user_id = u)
$$;
revoke execute on function public.trg_chat_can(uuid, uuid) from public, anon, authenticated;

-- Perechea de chei a mea. replace_it = am pierdut-o pe cea veche: copiile vechi nu mai folosesc, ceilalți mi le fac din nou.
create or replace function public.chat_set_identity(p text, b text, replace_it boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Nu ai permisiune'; end if;
  if replace_it then delete from chat_identity where user_id = auth.uid(); end if;
  insert into chat_identity (user_id, pub, box) values (auth.uid(), p, b) on conflict do nothing;
  return found;
end $$;

-- Starea unui cor: versiunea cheii, cine mai are nevoie de o copie, câți sunt pregătiți
create or replace function public.chat_state(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e int; begin
  if not is_member(c) then raise exception 'Nu ai permisiune'; end if;
  select coalesce(max(epoch), 0) into e from chat_epochs where choir_id = c;
  return jsonb_build_object(
    'epoch', e,
    'stale', coalesce((select stale from chat_epochs where choir_id = c and epoch = e), false),
    'total', (select count(*) from members where choir_id = c and status = 'activ'),
    'ready', (select count(*) from members m join chat_identity i using (user_id) where m.choir_id = c and m.status = 'activ'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', i.user_id, 'pub', i.pub,
        'has', (select coalesce(jsonb_agg(k.epoch), '[]') from chat_keys k where k.choir_id = c and k.user_id = i.user_id)))
      from chat_identity i where trg_chat_can(c, i.user_id)), '[]'));
end $$;

-- Copii ale cheii pentru cine nu le are: [{user_id, pub, epoch, wrapped}]
create or replace function public.chat_put_keys(c uuid, keys jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int; begin
  if not is_member(c) then raise exception 'Nu ai permisiune'; end if;
  insert into chat_keys (choir_id, epoch, user_id, wrapped)
    select c, k.epoch, k.user_id, k.wrapped
    from jsonb_to_recordset(keys) as k(user_id uuid, pub text, epoch int, wrapped text)
    join chat_identity i on i.user_id = k.user_id and i.pub = k.pub
    join chat_epochs e on e.choir_id = c and e.epoch = k.epoch
    where trg_chat_can(c, k.user_id)
    on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Cheie nouă. Prima (= pornirea criptării) doar de administratorul general; următoarele când cineva iese din cor.
create or replace function public.chat_new_epoch(c uuid, e int, k_chk text, keys jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(c) or (e = 1 and not is_super()) then raise exception 'Nu ai permisiune'; end if;
  perform pg_advisory_xact_lock(hashtext('chat' || c));
  if e <> (select coalesce(max(epoch), 0) + 1 from chat_epochs where choir_id = c) then return false; end if;
  insert into chat_epochs (choir_id, epoch, chk) values (c, e, k_chk);
  perform chat_put_keys(c, keys);
  if not exists (select 1 from chat_keys where choir_id = c and epoch = e and user_id = auth.uid()) then
    raise exception 'Lipsește cheia ta';
  end if;
  return true;
end $$;

-- Cineva iese din cor: pierde copiile, iar următorul telefon care deschide aplicația face o cheie nouă
create or replace function public.trg_chat_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (old.status <> 'activ' or new.status = 'activ') then return null; end if;
  if exists (select 1 from app_admins where user_id = old.user_id) then return null; end if;
  delete from chat_keys where choir_id = old.choir_id and user_id = old.user_id;
  update chat_epochs set stale = true where choir_id = old.choir_id
    and epoch = (select max(epoch) from chat_epochs where choir_id = old.choir_id);
  return null;
end $$;
drop trigger if exists chat_leave on public.members;
create trigger chat_leave after delete or update of status on public.members for each row execute function trg_chat_leave();

-- Mesaje: enc = versiunea cheii (null = mesaj vechi, necriptat); has_text = are și text, nu doar fișier
alter table public.messages add column if not exists enc int;
alter table public.messages add column if not exists has_text boolean not null default true;
grant update (body, has_text) on public.messages to authenticated;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check check (
  case when enc is null then length(trim(body)) <= 2000 and (length(trim(body)) >= 1 or file_path is not null)
       else length(body) between 20 and 16000 end);

-- După pornire nu se mai primește nimic necriptat (nici de la o aplicație veche rămasă deschisă)
create or replace function public.trg_message_enc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.enc is null then
    if (tg_op = 'INSERT' or new.body is distinct from old.body) and exists (select 1 from chat_epochs where choir_id = new.choir_id) then
      raise exception 'Chatul e criptat acum. Închide și deschide din nou aplicația.';
    end if;
  elsif not exists (select 1 from chat_epochs where choir_id = new.choir_id and epoch = new.enc) then
    raise exception 'Cheie necunoscută';
  end if;
  return new;
end $$;
drop trigger if exists message_enc on public.messages;
create trigger message_enc before insert or update on public.messages for each row execute function trg_message_enc();

create or replace function public.trg_message_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id; new.choir_id := old.choir_id; new.channel := old.channel;
  new.user_id := old.user_id; new.name := old.name; new.created_at := old.created_at;
  new.body := trim(new.body);
  -- criptarea unui mesaj vechi nu e o editare
  new.edited_at := case when new.body is distinct from old.body and not (old.enc is null and new.enc is not null) then now() else old.edited_at end;
  return new;
end $$;

-- Criptarea mesajelor vechi, din aplicația administratorului general. old_body: dacă s-a schimbat între timp, se reia.
create or replace function public.chat_convert(m uuid, old_body text, new_body text, e int, new_path text, txt boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_super() then raise exception 'Doar administratorul aplicației'; end if;
  update messages set body = new_body, enc = e, has_text = txt, file_path = new_path, file_name = null
    where id = m and enc is null and body = old_body;
  return found;
end $$;

-- 025, acum și pentru mesaje criptate: fără text = has_text false
create or replace function public.chat_expire_files(c uuid) returns setof text
language plpgsql security definer set search_path = public as $$
begin
  if not is_leader(c) then return; end if;
  return query
  with old as (
    select id, file_path, (case when enc is null then coalesce(trim(body), '') = '' else not has_text end) as empty from messages
    where choir_id = c and file_path is not null
      and (file_type like 'audio/%' or file_type like 'video/%')
      and created_at < now() - interval '92 days'
  ), del as (
    delete from messages m using old where m.id = old.id and old.empty returning old.file_path
  ), upd as (
    update messages m set file_path = null, file_name = null, file_size = null, file_type = null
    from old where m.id = old.id and not old.empty returning old.file_path
  )
  select file_path from del union all select file_path from upd;
end $$;

-- Notificarea: textul criptat merge ca atare și se deschide pe telefon (public/sw.js). Prea lung → doar „Mesaj nou”.
create or replace function public.trg_message_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare purl text; psecret text; ids jsonb; extra jsonb := '{}';
begin
  select value into purl from app_secrets where key = 'push_url';
  select value into psecret from app_secrets where key = 'push_secret';
  if purl is null then return new; end if;
  select coalesce(jsonb_agg(distinct m.user_id), '[]'::jsonb) into ids
    from members m join push_subscriptions p on p.user_id = m.user_id
    where m.choir_id = new.choir_id and m.status = 'activ' and m.user_id is distinct from new.user_id
      and (new.channel = 'cor' or m.voice = new.channel or m.role in ('admin', 'dirijor'));
  if jsonb_array_length(ids) = 0 then return new; end if;
  if new.enc is not null and length(new.body) <= 2600 then
    extra := jsonb_build_object('enc', jsonb_build_object('id', new.id, 'c', new.choir_id, 'ch', new.channel, 'e', new.enc, 'b', new.body));
  end if;
  perform net.http_post(url := purl,
    body := jsonb_build_object('user_ids', ids,
      'title', '💬 ' || new.name || case when new.channel = 'cor' then '' else ' (' || new.channel || ')' end,
      'body', case when new.enc is not null then 'Mesaj nou'
        else left(coalesce(nullif(regexp_replace(new.body, '[*_~]', '', 'g'), ''), '📎 ' || new.file_name), 140) end,
      'url', '#/chat/' || new.channel) || extra,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', psecret));
  return new;
exception when others then
  raise warning 'chat push: %', sqlerrm;
  return new;
end $$;

revoke execute on function public.trg_chat_leave(), public.trg_message_enc(), public.trg_message_edit(), public.trg_message_push() from public, anon, authenticated;
revoke execute on function public.chat_set_identity(text, text, boolean), public.chat_state(uuid), public.chat_put_keys(uuid, jsonb),
  public.chat_new_epoch(uuid, int, text, jsonb), public.chat_convert(uuid, text, text, int, text, boolean), public.chat_expire_files(uuid) from public, anon;
grant execute on function public.chat_set_identity(text, text, boolean), public.chat_state(uuid), public.chat_put_keys(uuid, jsonb),
  public.chat_new_epoch(uuid, int, text, jsonb), public.chat_convert(uuid, text, text, int, text, boolean), public.chat_expire_files(uuid) to authenticated;
