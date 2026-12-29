-- 037: fiecare vede în listă doar corurile lui (membru sau cu cerere trimisă). Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- În alt cor se intră doar cu codul sau linkul primit; administratorul general le vede pe toate în admin_choirs().
-- (Dacă rulezi din nou 012, rulează apoi și 037.)

create or replace function public.list_choirs() returns table (id uuid, name text, members int, my_status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name,
    (select count(*)::int from members x where x.choir_id = c.id and x.status = 'activ'),
    m.status
  from choirs c join members m on m.choir_id = c.id and m.user_id = auth.uid()
  where mfa_ok() order by c.created_at
$$;
revoke execute on function public.list_choirs() from public, anon;
grant execute on function public.list_choirs() to authenticated;
