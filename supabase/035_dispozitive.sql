-- 035: lista dispozitivelor conectate la contul meu. Se rulează o dată în Supabase › SQL Editor, după 034. Se poate rula din nou.
-- (Dacă rulezi din nou 034, rulează apoi și 035.) Fiecare își vede și își poate închide doar sesiunile lui.
-- Nu se mai cere parola după o lună pe dispozitivele intrate cu QR: se văd în listă și se scot de acolo.

create or replace function public.trg_is_qr() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from qr_sessions where sid = (auth.jwt()->>'session_id')::uuid and user_id = auth.uid())
$$;
-- Numele a rămas de la limita de o lună; acum doar ține minte că sesiunea e făcută prin QR
create or replace function public.qr_limit(sid uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from auth.sessions s where s.id = qr_limit.sid and s.user_id = u) then raise exception 'Sesiune negăsită'; end if;
  delete from qr_sessions q where not exists (select 1 from auth.sessions s where s.id = q.sid);
  insert into qr_sessions (sid, user_id) values (qr_limit.sid, u);
end $$;
update auth.sessions set not_after = null where id in (select sid from public.qr_sessions);
drop function if exists public.qr_renew();

-- Numele dispozitivului intrat cu QR: sesiunea lui o face serverul, deci browserul din ea ar fi greșit la început
alter table public.qr_sessions add column if not exists device text check (length(device) <= 60);

create or replace function public.qr_put(link text, sealed text, dev text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not qr_can() then raise exception 'Nu ai permisiune'; end if;
  delete from qr_links where user_id = auth.uid() or created_at < now() - interval '2 minutes';
  insert into qr_links (id, user_id, box, device) values (link, auth.uid(), sealed, dev);
  update qr_sessions set device = dev where sid = (
    select sid from qr_sessions where user_id = auth.uid() and device is null and created_at > now() - interval '2 minutes'
    order by created_at desc limit 1);
end $$;

create or replace function public.my_devices() returns table (
  id uuid, device text, agent text, qr boolean, current boolean, created_at timestamptz, used_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, q.device, s.user_agent, q.sid is not null, s.id = (auth.jwt()->>'session_id')::uuid,
    s.created_at, greatest(s.created_at, s.refreshed_at at time zone 'utc')
  from auth.sessions s left join qr_sessions q on q.sid = s.id
  where s.user_id = auth.uid() and mfa_ok() and (s.not_after is null or s.not_after > now())
  order by 5 desc, 7 desc
$$;

create or replace function public.drop_device(d uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Nu ai permisiune'; end if;
  delete from auth.sessions where id = d and user_id = auth.uid();
end $$;

revoke execute on function public.my_devices(), public.drop_device(uuid) from public, anon;
grant execute on function public.my_devices(), public.drop_device(uuid) to authenticated;
