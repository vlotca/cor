-- 036: vocea se alege doar la înscriere. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- • Coristul nu își mai poate schimba vocea (altfel ar putea citi chatul altei voci); numele da.
-- • Vocea o schimbă doar dirijorul corului (rolul admin) sau administratorul general.

revoke update on public.members from public, anon, authenticated;
revoke update (voice) on public.members from public, anon, authenticated;
grant update (name) on public.members to authenticated;

create or replace function public.set_voice(c uuid, uid uuid, new_voice text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  if new_voice is null or new_voice not in ('S', 'A', 'T', 'B') then raise exception 'Valoare greșită'; end if;
  if uid = (select owner_id from choirs where id = c) and not is_owner(c) then raise exception 'Nu ai permisiune'; end if;
  update members set voice = new_voice where choir_id = c and user_id = uid;
  if not found then raise exception 'Membrul nu există'; end if;
end $$;
revoke execute on function public.set_voice(uuid, uuid, text) from public, anon;
grant execute on function public.set_voice(uuid, uuid, text) to authenticated;
