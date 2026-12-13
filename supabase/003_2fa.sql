-- ═══ Verificare în 2 pași (2FA, cod din aplicație tip Google Authenticator) ═══
-- Opțională pentru fiecare utilizator. Dacă cineva a activat-o, baza de date îi cere
-- codul (nivel aal2) ca să vadă sau să scrie ceva în cor. Se poate rula de mai multe ori.

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Toate regulile de acces trec prin aceste funcții, deci le adăugăm verificarea aici
create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ')
$$;
create or replace function public.is_leader(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role in ('admin', 'dirijor'))
$$;
create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role = 'admin')
$$;
create or replace function public.my_choirs() returns table (
  choir_id uuid, choir_name text, name text, voice text, role text, status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, m.name, m.voice, m.role, m.status
  from members m join choirs c on c.id = m.choir_id
  where m.user_id = auth.uid() and mfa_ok() order by m.created_at
$$;

-- Rânduri proprii (prezență, profil în cor, abonamente push) cer și ele codul
drop policy if exists mfa on public.members;
create policy mfa on public.members as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());
drop policy if exists mfa on public.attendance;
create policy mfa on public.attendance as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());
drop policy if exists mfa on public.push_subscriptions;
create policy mfa on public.push_subscriptions as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());
