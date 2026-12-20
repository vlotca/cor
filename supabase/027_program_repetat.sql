-- 027: repetarea trece de la anunțuri la Program (evenimente)
-- events.repeat: după ce trece, evenimentul se copiază automat la următoarea dată (fără prezențe/cântări)
alter table public.events add column if not exists repeat text;
alter table public.events drop constraint if exists events_repeat_check;
alter table public.events add constraint events_repeat_check
  check (repeat is null or repeat in ('saptamanal', '2saptamani', 'lunar'));

-- pas următor, ținând ora locală (Madrid) și la schimbarea orei
create or replace function public.next_repeat(t timestamptz, r text) returns timestamptz
language sql immutable as $$
  select ((t at time zone 'Europe/Madrid') + case r when 'lunar' then interval '1 month' when '2saptamani' then interval '14 days' else interval '7 days' end) at time zone 'Europe/Madrid'
$$;

-- apelată la deschiderea Programului: creează următoarea dată pentru cele repetate care au trecut
create or replace function public.events_roll(c uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e record; t timestamptz;
begin
  if not is_member(c) then return; end if;
  for e in select * from events where choir_id = c and repeat is not null and starts_at < now() - interval '3 hours' for update skip locked loop
    t := e.starts_at;
    while t < now() - interval '3 hours' loop t := next_repeat(t, e.repeat); end loop;
    update events set repeat = null where id = e.id;
    insert into events (choir_id, kind, title, starts_at, place, notes, repeat, created_by)
    values (e.choir_id, e.kind, e.title, t, e.place, e.notes, e.repeat, e.created_by);
  end loop;
end $$;
revoke execute on function public.events_roll(uuid) from public, anon;
grant execute on function public.events_roll(uuid) to authenticated;

-- anunțurile repetate existente (din 026) devin evenimente repetate în Program
do $$
declare a record; t timestamptz;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'announcements' and column_name = 'repeat') then return; end if;
  for a in execute 'select * from public.announcements where repeat is not null and ends_at is not null' loop
    t := a.ends_at;
    while t < now() loop t := public.next_repeat(t, a.repeat); end loop;
    insert into public.events (choir_id, kind, title, starts_at, notes, repeat, created_by)
    values (a.choir_id, case when a.title ilike '%repeti%' then 'repetitie' else 'altul' end, left(a.title, 100), t, left(a.body, 2000), a.repeat, a.created_by);
    delete from public.announcements where id = a.id;
  end loop;
end $$;
