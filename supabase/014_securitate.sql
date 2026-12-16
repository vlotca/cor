-- 014: revizie de securitate (16 dec). Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- 1) Chat: maxim 20 mesaje pe minut și 500 pe zi de la fiecare (anti-spam și anti-notificări în masă).
-- 2) Intrare în cor: maxim 10 coduri greșite pe oră; notificarea „Cerere nouă” pleacă o singură dată.
-- 3) Funcțiile: nimeni neautentificat (anon) nu le mai poate apela; cele interne nici din aplicație.
-- 4) Tabelele: anon nu are acces la niciuna.

-- 1) Limite la chat
create or replace function public.trg_message_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from messages where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Prea multe mesaje. Așteaptă un minut.';
  end if;
  if (select count(*) from messages where user_id = auth.uid() and created_at > now() - interval '1 day') >= 500 then
    raise exception 'Ai atins limita de mesaje pe azi.';
  end if;
  return new;
end $$;
drop trigger if exists message_limit on public.messages;
create trigger message_limit before insert on public.messages for each row execute function trg_message_limit();
create index if not exists messages_user on public.messages(user_id, created_at desc);

-- 2) Coduri greșite și notificare unică
create table if not exists public.join_fails (user_id uuid not null, ts timestamptz not null default now());
create index if not exists join_fails_user on public.join_fails(user_id, ts);
alter table public.join_fails enable row level security;
revoke all on public.join_fails from anon, authenticated;
grant all on public.join_fails to service_role;

create or replace function public.join_choir(code text, my_name text, my_voice text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text; n int;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  delete from join_fails where ts < now() - interval '1 day';
  if (select count(*) from join_fails where user_id = auth.uid() and ts > now() - interval '1 hour') >= 10 then
    raise exception 'Prea multe încercări. Încearcă din nou peste o oră.';
  end if;
  select id, name into cid, cname from choirs
    where regexp_replace(upper(join_code), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(code, '')), '[^A-Z0-9]', '', 'g')
    limit 1;
  if cid is null then
    insert into join_fails (user_id) values (auth.uid());
    return null; -- aplicația arată „Cod greșit” (o excepție ar anula și înregistrarea încercării)
  end if;
  insert into members (choir_id, user_id, name, voice)
    values (cid, auth.uid(), trim(my_name), my_voice)
    on conflict (choir_id, user_id) do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform notify_leaders(cid, 'Cerere nouă în cor', trim(my_name) || ' vrea să intre în ' || cname, '#/membri');
  end if;
  return cid;
end $$;

-- 3) Funcții: aplicația (authenticated) le păstrează pe ale ei; anon și public pierd tot; interne închise.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if f.proname like 'trg\_%' or f.proname like 'notify\_%' then
      execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
      execute format('revoke execute on function %s from public, anon', f.sig);
    end if;
  end loop;
end $$;
-- Codul fix (008): schimbarea codului nu se face din aplicație decât de administratorul general (update_choir)
revoke execute on function public.new_choir_code(uuid) from authenticated;
do $$ begin
  revoke execute on function public.set_choir_code(uuid, text) from authenticated;
exception when undefined_function then null; end $$;

-- 4) Tabele: nimic pentru anon
revoke all on all tables in schema public from anon;
