-- 028: evenimentul repetat are „Până la” (repeat_until); după această zi nu mai apare următoarea dată
alter table public.events add column if not exists repeat_until date;

create or replace function public.events_roll(c uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e record; t timestamptz;
begin
  if not is_member(c) then return; end if;
  for e in select * from events where choir_id = c and repeat is not null and starts_at < now() - interval '3 hours' for update skip locked loop
    t := e.starts_at;
    while t < now() - interval '3 hours' loop t := next_repeat(t, e.repeat); end loop;
    update events set repeat = null where id = e.id;
    if e.repeat_until is null or (t at time zone 'Europe/Madrid')::date <= e.repeat_until then
      insert into events (choir_id, kind, title, starts_at, place, notes, repeat, repeat_until, created_by)
      values (e.choir_id, e.kind, e.title, t, e.place, e.notes, e.repeat, e.repeat_until, e.created_by);
    end if;
  end loop;
end $$;
revoke execute on function public.events_roll(uuid) from public, anon;
grant execute on function public.events_roll(uuid) to authenticated;

-- anunțurile mutate de 027 aveau data ca „până la”: o punem în repeat_until și prima dată devine sâmbăta următoare, 10:00
update public.events
set repeat_until = (starts_at at time zone 'Europe/Madrid')::date,
    starts_at = ((date_trunc('day', now() at time zone 'Europe/Madrid')
      + ((6 - extract(dow from now() at time zone 'Europe/Madrid')::int + 7) % 7) * interval '1 day' + interval '10 hours') at time zone 'Europe/Madrid')
where repeat is not null and repeat_until is null and starts_at > now() + interval '35 days';
