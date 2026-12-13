-- 011: blocări în baza de date (nu doar în aplicație).
-- 1) Coriștii nu mai adaugă / modifică / șterg cântări și fișiere; doar dirijorii.
-- 2) Prezența: fiecare își vede doar răspunsul lui; dirijorii văd tot. Coriștii primesc doar numere (attendance_summary).
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.

drop policy if exists songs_propose on public.songs;
drop policy if exists songs_own_update on public.songs;
drop policy if exists songs_own_delete on public.songs;

drop policy if exists cor_insert on storage.objects;
create policy cor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cor' and is_leader(((storage.foldername(name))[1])::uuid));
drop policy if exists cor_delete on storage.objects;
create policy cor_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cor' and is_leader(((storage.foldername(name))[1])::uuid));

drop policy if exists att_read on public.attendance;
create policy att_read on public.attendance for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from events e where e.id = event_id and is_leader(e.choir_id)));

-- Numărul de răspunsuri pe eveniment, voce și status (fără nume), pentru orice membru
create or replace function public.attendance_summary(ids uuid[])
returns table (event_id uuid, voice text, status text, n int)
language sql stable security definer set search_path = public as $$
  select a.event_id, m.voice, a.status, count(*)::int
  from attendance a
  join events e on e.id = a.event_id
  join members m on m.choir_id = e.choir_id and m.user_id = a.user_id and m.status = 'activ'
  where a.event_id = any(ids) and is_member(e.choir_id)
  group by a.event_id, m.voice, a.status
$$;
revoke execute on function public.attendance_summary(uuid[]) from public, anon;
grant execute on function public.attendance_summary(uuid[]) to authenticated;
