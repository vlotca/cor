-- 007: coriștii propun cântări/partituri; apar la toți doar după ce le aprobă un dirijor.
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
alter table public.songs add column if not exists approved boolean not null default true;

drop policy if exists songs_read on public.songs;
create policy songs_read on public.songs for select to authenticated
  using (is_member(choir_id) and (approved or is_leader(choir_id) or created_by = auth.uid()));
-- corist: propune (neaprobată), își modifică/șterge propunerea cât încă nu e aprobată
drop policy if exists songs_propose on public.songs;
create policy songs_propose on public.songs for insert to authenticated
  with check (is_member(choir_id) and created_by = auth.uid() and not approved);
drop policy if exists songs_own_update on public.songs;
create policy songs_own_update on public.songs for update to authenticated
  using (created_by = auth.uid() and not approved) with check (created_by = auth.uid() and not approved);
drop policy if exists songs_own_delete on public.songs;
create policy songs_own_delete on public.songs for delete to authenticated
  using (created_by = auth.uid() and not approved);

-- fișiere: coristul urcă/șterge doar în dosarul propunerii lui neaprobate (cor/<cor>/<cântare>/…)
create or replace function public.my_proposal(folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from songs where id::text = folder and created_by = auth.uid() and not approved)
$$;
revoke execute on function public.my_proposal(text) from public, anon;
grant execute on function public.my_proposal(text) to authenticated;
drop policy if exists cor_insert on storage.objects;
create policy cor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cor' and (is_leader(((storage.foldername(name))[1])::uuid)
    or (is_member(((storage.foldername(name))[1])::uuid) and my_proposal((storage.foldername(name))[2]))));
drop policy if exists cor_delete on storage.objects;
create policy cor_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cor' and (is_leader(((storage.foldername(name))[1])::uuid)
    or (is_member(((storage.foldername(name))[1])::uuid) and my_proposal((storage.foldername(name))[2]))));

-- avize: dirijorii află de propunere, coristul află când e aprobată
create or replace function public.trg_song_proposal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and not new.approved then
    perform notify_leaders(new.choir_id, 'Partitură propusă',
      coalesce((select name from members where choir_id = new.choir_id and user_id = new.created_by), 'Un corist')
      || ': ' || new.title, '#/cantare/' || new.id);
  elsif tg_op = 'UPDATE' and new.approved and not old.approved and new.created_by is not null then
    perform notify_user(new.created_by, 'Partitură aprobată', new.title, '#/cantare/' || new.id);
  end if;
  return new;
end $$;
revoke execute on function public.trg_song_proposal() from public, anon, authenticated;
drop trigger if exists song_proposal on public.songs;
create trigger song_proposal after insert or update of approved on public.songs
  for each row execute function public.trg_song_proposal();
