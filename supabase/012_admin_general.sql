-- 012: administrator general al aplicației (Veaceslav).
-- • Gestionează TOATE corurile fără să fie membru în ele (vede, acceptă membri, numește dirijori, redenumește, schimbă codul).
-- • Doar el creează coruri (maxim 5 în total deocamdată) și nu devine membru automat.
-- • Poate intra sau ieși singur ca membru (corist cu voce) din orice cor.
-- • Oricine vede lista corurilor și cere să intre cu codul (rămâne în așteptare până îl acceptă adminul corului).
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.

create table if not exists public.app_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;
grant all on public.app_admins to service_role;

-- Administratorul general = adminul principal al corului existent (cel mai vechi cor)
insert into public.app_admins (user_id)
  select owner_id from public.choirs where owner_id is not null order by created_at limit 1
  on conflict do nothing;

create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from app_admins where user_id = auth.uid())
$$;
revoke execute on function public.is_super() from public, anon;
grant execute on function public.is_super() to authenticated;

-- Toate regulile trec prin aceste funcții: administratorul general trece peste tot
create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and (exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ')
                       or exists (select 1 from app_admins where user_id = auth.uid()))
$$;
create or replace function public.is_leader(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and (exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role in ('admin', 'dirijor'))
                       or exists (select 1 from app_admins where user_id = auth.uid()))
$$;
create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and (exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role = 'admin')
                       or exists (select 1 from app_admins where user_id = auth.uid()))
$$;
create or replace function public.is_owner(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and (exists (select 1 from choirs where id = c and owner_id = auth.uid())
                       or exists (select 1 from app_admins where user_id = auth.uid()))
$$;

drop policy if exists choirs_read on public.choirs;
create policy choirs_read on public.choirs for select to authenticated
  using (is_super() or exists (select 1 from members m where m.choir_id = choirs.id and m.user_id = auth.uid()));

-- Corurile mele. Administratorul general le primește pe toate (member = false unde nu e membru).
drop function if exists public.my_choirs();
create function public.my_choirs() returns table (
  choir_id uuid, choir_name text, name text, voice text, role text, status text, member boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, m.name, m.voice, m.role, m.status, true
  from members m join choirs c on c.id = m.choir_id
  where m.user_id = auth.uid() and mfa_ok()
  union all
  select c.id, c.name,
    coalesce((select x.name from members x where x.user_id = auth.uid() limit 1), 'Administrator'),
    null, 'admin', 'activ', false
  from choirs c
  where is_super() and not exists (select 1 from members m where m.choir_id = c.id and m.user_id = auth.uid())
$$;
revoke execute on function public.my_choirs() from public, anon;
grant execute on function public.my_choirs() to authenticated;

-- Lista corurilor (fără cod), pentru oricine: ca să știe unde poate cere să intre
create or replace function public.list_choirs() returns table (id uuid, name text, members int, my_status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name,
    (select count(*)::int from members x where x.choir_id = c.id and x.status = 'activ'),
    (select m.status from members m where m.choir_id = c.id and m.user_id = auth.uid())
  from choirs c where auth.uid() is not null order by c.created_at
$$;
revoke execute on function public.list_choirs() from public, anon;
grant execute on function public.list_choirs() to authenticated;

-- Pentru administratorul general: toate corurile cu codul lor
create or replace function public.admin_choirs() returns table (id uuid, name text, join_code text, members int, pending int, me_member boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.join_code,
    (select count(*)::int from members x where x.choir_id = c.id and x.status = 'activ'),
    (select count(*)::int from members x where x.choir_id = c.id and x.status <> 'activ'),
    exists (select 1 from members m where m.choir_id = c.id and m.user_id = auth.uid())
  from choirs c where is_super() order by c.created_at
$$;
revoke execute on function public.admin_choirs() from public, anon;
grant execute on function public.admin_choirs() to authenticated;

-- Doar administratorul general creează coruri (maxim 5). Nu devine membru automat.
drop function if exists public.create_choir(text, text, text);
create or replace function public.create_choir(cname text, code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; k text := upper(trim(coalesce(code, '')));
begin
  if not is_super() then raise exception 'Doar administratorul aplicației creează coruri'; end if;
  if (select count(*) from choirs) >= 5 then raise exception 'Maxim 5 coruri deocamdată'; end if;
  if k = '' then k := upper(substr(md5(random()::text), 1, 6)); end if;
  if k !~ '^[A-Z0-9-]{4,12}$' then raise exception 'Codul: 4–12 litere, cifre sau cratimă'; end if;
  if exists (select 1 from choirs where regexp_replace(join_code, '[^A-Z0-9]', '', 'g') = regexp_replace(k, '[^A-Z0-9]', '', 'g')) then
    raise exception 'Codul e deja folosit de alt cor';
  end if;
  insert into choirs (name, join_code, created_by, owner_id) values (trim(cname), k, auth.uid(), auth.uid()) returning id into cid;
  return cid;
end $$;
revoke execute on function public.create_choir(text, text) from public, anon;
grant execute on function public.create_choir(text, text) to authenticated;

-- Nume și cod: doar administratorul general schimbă codul
create or replace function public.update_choir(c uuid, cname text, code text) returns void
language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(coalesce(code, '')));
begin
  if not is_super() then raise exception 'Doar administratorul aplicației'; end if;
  if length(trim(cname)) < 2 then raise exception 'Numele e prea scurt'; end if;
  if k !~ '^[A-Z0-9-]{4,12}$' then raise exception 'Codul: 4–12 litere, cifre sau cratimă'; end if;
  if exists (select 1 from choirs where id <> c and regexp_replace(join_code, '[^A-Z0-9]', '', 'g') = regexp_replace(k, '[^A-Z0-9]', '', 'g')) then
    raise exception 'Codul e deja folosit de alt cor';
  end if;
  update choirs set name = trim(cname), join_code = k where id = c;
end $$;
revoke execute on function public.update_choir(uuid, text, text) from public, anon;
grant execute on function public.update_choir(uuid, text, text) to authenticated;

-- Administratorul general intră (direct activ) sau iese ca membru dintr-un cor
create or replace function public.super_membership(c uuid, join_it boolean, my_name text, my_voice text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_super() then raise exception 'Doar administratorul aplicației'; end if;
  if join_it then
    insert into members (choir_id, user_id, name, voice, role, status)
      values (c, auth.uid(), trim(my_name), coalesce(my_voice, 'S'), 'admin', 'activ')
      on conflict (choir_id, user_id) do update set status = 'activ';
  else
    delete from members where choir_id = c and user_id = auth.uid();
  end if;
end $$;
revoke execute on function public.super_membership(uuid, boolean, text, text) from public, anon;
grant execute on function public.super_membership(uuid, boolean, text, text) to authenticated;
