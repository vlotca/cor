-- 006: adminul principal își alege codul corului (ex. EMSMAD). 4–8 litere/cifre, unic.
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
create or replace function public.set_choir_code(c uuid, code text) returns text
language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(code));
begin
  if not is_owner(c) then raise exception 'Doar adminul principal schimbă codul'; end if;
  if k !~ '^[A-Z0-9]{4,8}$' then raise exception 'Codul: 4–8 litere sau cifre, fără spații'; end if;
  if exists (select 1 from choirs where join_code = k and id <> c) then raise exception 'Codul e deja folosit de alt cor'; end if;
  update choirs set join_code = k where id = c;
  return k;
end $$;
revoke execute on function public.set_choir_code(uuid, text) from public, anon;
grant execute on function public.set_choir_code(uuid, text) to authenticated;

-- Codul corului Emaus Madrid (doar dacă e un singur cor în bază)
update choirs set join_code = 'EMSMAD' where (select count(*) from choirs) = 1;
