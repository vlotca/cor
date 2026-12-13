-- 010: codul corului Emaus Madrid devine EMAUS-MAD (fix). La intrare, cratima și spațiile nu contează
-- (EMAUS-MAD, emausmad, Emaus Mad merg toate). Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
update public.choirs set join_code = 'EMAUS-MAD' where join_code in ('EMSMAD', 'EMAUS-MAD') or (select count(*) from public.choirs) = 1;

create or replace function public.join_choir(code text, my_name text, my_voice text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  select id, name into cid, cname from choirs
    where regexp_replace(upper(join_code), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(code, '')), '[^A-Z0-9]', '', 'g')
    limit 1;
  if cid is null then raise exception 'Cod greșit. Cere-l din nou dirijorului.'; end if;
  insert into members (choir_id, user_id, name, voice)
    values (cid, auth.uid(), trim(my_name), my_voice)
    on conflict (choir_id, user_id) do nothing;
  perform notify_leaders(cid, 'Cerere nouă în cor', trim(my_name) || ' vrea să intre în ' || cname, '#/membri');
  return cid;
end $$;

-- Codul corului îl vede orice membru activ (ca să-l poată da mai departe)
create or replace function public.choir_code(c uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(c) then raise exception 'Nu ai permisiune'; end if;
  return (select join_code from choirs where id = c);
end $$;
