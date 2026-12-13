-- 005: la schimbarea rolului nu mai trimite „Bun venit în cor!”, ci „Rol nou” (admin secundar / dirijor).
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou fără probleme.

create or replace function public.set_member(c uuid, uid uuid, new_role text, new_status text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; cur_status text; owner uuid;
begin
  if not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  if new_role not in ('admin', 'dirijor', 'corist') or new_status not in ('activ', 'asteptare') then
    raise exception 'Valoare greșită';
  end if;
  select role, status into cur, cur_status from members where choir_id = c and user_id = uid;
  if cur is null then raise exception 'Membrul nu există'; end if;
  select owner_id into owner from choirs where id = c;
  if uid = owner then raise exception 'Adminul principal nu poate fi schimbat (doar predat de el)'; end if;
  if (cur = 'admin' or new_role = 'admin') and not is_owner(c) then
    raise exception 'Doar adminul principal numește sau scoate admini';
  end if;
  update members set role = new_role, status = new_status where choir_id = c and user_id = uid;
  if new_status = 'activ' and cur_status <> 'activ' then
    perform notify_user(uid, 'Bun venit în cor!', 'Ai fost acceptat. Deschide aplicația.', '#/');
  elsif new_status = 'activ' and new_role <> cur and new_role <> 'corist' then
    perform notify_user(uid, 'Rol nou în cor',
      case new_role when 'admin' then 'Ai fost numit admin secundar.' else 'Ai fost numit dirijor.' end, '#/');
  end if;
end $$;
