-- 017: administratorul general poate pune o parolă temporară unui membru care și-a uitat-o
create extension if not exists pgcrypto with schema extensions;

create or replace function public.admin_set_password(uid uuid, pw text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_super() then raise exception 'Doar administratorul general poate reseta parole'; end if;
  if length(coalesce(pw, '')) < 8 then raise exception 'Parola trebuie să aibă cel puțin 8 caractere'; end if;
  if not exists (select 1 from members where user_id = uid) then raise exception 'Membru necunoscut'; end if;
  update auth.users set encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf')), updated_at = now() where id = uid;
end $$;
revoke execute on function public.admin_set_password(uuid, text) from public, anon;
grant execute on function public.admin_set_password(uuid, text) to authenticated;
