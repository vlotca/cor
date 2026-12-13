-- ═══ Admin principal ═══
-- Fiecare cor are un singur admin principal (owner_id): doar el numește sau scoate adminii secundari
-- și poate preda rolul de admin principal altui admin. Adminii secundari acceptă membri, pun
-- dirijori/coriști, adaugă partituri și evenimente, dar nu se pot atinge de alți admini.
-- Se poate rula de mai multe ori.

alter table public.choirs add column if not exists owner_id uuid references auth.users(id) on delete set null;
update public.choirs set owner_id = created_by where owner_id is null;
grant select (owner_id) on public.choirs to authenticated;

create or replace function public.is_owner(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from choirs where id = c and owner_id = auth.uid())
$$;
revoke execute on function public.is_owner(uuid) from public, anon;
grant execute on function public.is_owner(uuid) to authenticated;

-- Corul nou: cine îl creează e admin principal
create or replace function public.trg_choir_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.owner_id := coalesce(new.owner_id, new.created_by);
  return new;
end $$;
revoke execute on function public.trg_choir_owner() from public, anon, authenticated;
drop trigger if exists choir_owner on public.choirs;
create trigger choir_owner before insert on public.choirs for each row execute function trg_choir_owner();

-- Schimbare rol / acceptare
create or replace function public.set_member(c uuid, uid uuid, new_role text, new_status text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; owner uuid;
begin
  if not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  if new_role not in ('admin', 'dirijor', 'corist') or new_status not in ('activ', 'asteptare') then
    raise exception 'Valoare greșită';
  end if;
  select role into cur from members where choir_id = c and user_id = uid;
  if cur is null then raise exception 'Membrul nu există'; end if;
  select owner_id into owner from choirs where id = c;
  if uid = owner then raise exception 'Adminul principal nu poate fi schimbat (doar predat de el)'; end if;
  if (cur = 'admin' or new_role = 'admin') and not is_owner(c) then
    raise exception 'Doar adminul principal numește sau scoate admini';
  end if;
  update members set role = new_role, status = new_status where choir_id = c and user_id = uid;
  if new_status = 'activ' then
    perform notify_user(uid, 'Bun venit în cor!', 'Ai fost acceptat. Deschide aplicația.', '#/');
  end if;
end $$;

-- Predau rolul de admin principal altui admin
create or replace function public.transfer_owner(c uuid, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(c) then raise exception 'Doar adminul principal poate preda rolul'; end if;
  if not exists (select 1 from members where choir_id = c and user_id = uid and role = 'admin' and status = 'activ') then
    raise exception 'Fă-l întâi admin';
  end if;
  update choirs set owner_id = uid where id = c;
end $$;
revoke execute on function public.transfer_owner(uuid, uuid) from public, anon;
grant execute on function public.transfer_owner(uuid, uuid) to authenticated;

-- Scoaterea din cor: oricine pleacă singur (în afară de adminul principal);
-- adminii scot coriști și dirijori; doar adminul principal scoate admini.
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated using (
  user_id <> coalesce((select owner_id from choirs where id = choir_id), '00000000-0000-0000-0000-000000000000')
  and (user_id = auth.uid() or (is_admin(choir_id) and role <> 'admin') or is_owner(choir_id))
);

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  if exists (select 1 from choirs c where c.owner_id = auth.uid()
             and (select count(*) from members x where x.choir_id = c.id) > 1) then
    raise exception 'Ești adminul principal: predă întâi rolul altui admin (din Membri)';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
