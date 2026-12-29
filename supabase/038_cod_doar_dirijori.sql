-- 038: codul corului îl văd doar dirijorii și administratorul general. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- (Dacă rulezi din nou 010, rulează apoi și 038.)

create or replace function public.choir_code(c uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_leader(c) then raise exception 'Nu ai permisiune'; end if;
  return (select join_code from choirs where id = c);
end $$;
revoke execute on function public.choir_code(uuid) from public, anon;
grant execute on function public.choir_code(uuid) to authenticated;
