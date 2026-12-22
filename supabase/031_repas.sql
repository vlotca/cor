-- 031: repas general (22 dec.). Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- 1) Corul primește notificare și când un program viitor își schimbă data/locul sau e anulat (până acum doar la creare).
-- 2) Codul trebuie să fie al corului ales din listă.
-- 3) Fișiere FLAC la cântări.

-- 1) Program schimbat / anulat
create or replace function public.trg_event_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.starts_at > now() then
      perform notify_choir(old.choir_id, '❌ Anulat: ' || old.title,
        to_char(old.starts_at at time zone 'Europe/Madrid', 'DD.MM HH24:MI') || coalesce(' · ' || old.place, ''), '#/');
    end if;
    return old;
  end if;
  if new.starts_at > now() and (new.starts_at is distinct from old.starts_at or new.place is distinct from old.place) then
    perform notify_choir(new.choir_id, '✏️ Schimbat: ' || new.title,
      to_char(new.starts_at at time zone 'Europe/Madrid', 'DD.MM HH24:MI') || coalesce(' · ' || new.place, ''), '#/eveniment/' || new.id);
  end if;
  return new;
end $$;
revoke execute on function public.trg_event_change() from public, anon, authenticated;
drop trigger if exists event_change_push on public.events;
create trigger event_change_push after update or delete on public.events for each row execute function public.trg_event_change();

-- 2) c = corul ales din listă (opțional): codul altui cor nu mai merge
drop function if exists public.join_choir(text, text, text);
create or replace function public.join_choir(code text, my_name text, my_voice text, c uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text; n int;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  delete from join_fails where ts < now() - interval '1 day';
  if (select count(*) from join_fails where user_id = auth.uid() and ts > now() - interval '1 hour') >= 10 then
    raise exception 'Prea multe încercări. Încearcă din nou peste o oră.';
  end if;
  select id, name into cid, cname from choirs
    where regexp_replace(upper(join_code), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(code, '')), '[^A-Z0-9]', '', 'g')
      and (c is null or id = c)
    limit 1;
  if cid is null then
    insert into join_fails (user_id) values (auth.uid());
    return null; -- aplicația arată „Cod greșit” (o excepție ar anula și înregistrarea încercării)
  end if;
  insert into members (choir_id, user_id, name, voice)
    values (cid, auth.uid(), trim(my_name), my_voice)
    on conflict (choir_id, user_id) do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform notify_leaders(cid, 'Cerere nouă în cor', trim(my_name) || ' vrea să intre în ' || cname, '#/membri');
  end if;
  return cid;
end $$;
revoke execute on function public.join_choir(text, text, text, uuid) from public, anon;
grant execute on function public.join_choir(text, text, text, uuid) to authenticated;

-- 3) FLAC în bucket-ul „cor”
update storage.buckets
set allowed_mime_types = array(select distinct unnest(allowed_mime_types || array['audio/flac']))
where id = 'cor' and allowed_mime_types is not null;
