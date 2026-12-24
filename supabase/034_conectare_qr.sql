-- 034: intrare pe alt dispozitiv cu cod QR. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- Înlocuiește și varianta cu cod de 6 cifre, dacă a fost rulată.
-- • Dispozitivul nou arată un QR cu o cheie publică de unică folosință. Telefonul conectat îl scanează, confirmă și lasă aici
--   un plic închis cu acea cheie (intrarea în cont și cheia chatului). Serverul nu îl poate deschide.
-- • Plicul se ia o singură dată, în 2 minute, doar cu secretul rămas pe dispozitivul nou (în QR e numai amprenta lui, id).
-- • Pe dispozitivul nou intrarea ține 30 de zile; apoi serverul o închide și se cere parola.
-- • Verificarea în 2 pași nu se mai cere acolo: a trecut-o telefonul care confirmă. La intrarea cu parola se cere ca înainte.
-- • Un dispozitiv intrat cu QR nu poate conecta altele, până nu scrie parola.
-- (Dacă rulezi din nou 003 sau 014, rulează apoi și 034.)

-- Sesiunile făcute prin QR; le scrie doar funcția „conectare”
create table if not exists public.qr_sessions (
  sid uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.qr_sessions enable row level security;
revoke all on public.qr_sessions from public, anon, authenticated;
grant all on public.qr_sessions to service_role;

create or replace function public.trg_is_qr() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from qr_sessions where sid = (auth.jwt()->>'session_id')::uuid
    and user_id = auth.uid() and created_at > now() - interval '31 days')
$$;
revoke execute on function public.trg_is_qr() from public, anon, authenticated;

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
      or trg_is_qr()
$$;
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Poate sesiunea aceasta să conecteze alt dispozitiv?
create or replace function public.qr_can() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and mfa_ok() and not trg_is_qr()
$$;
revoke execute on function public.qr_can() from public, anon;
grant execute on function public.qr_can() to authenticated;

drop function if exists public.qr_put(text, text, text, text);
drop function if exists public.qr_take(text, text);
drop table if exists public.qr_links;
create table public.qr_links (
  id text primary key check (length(id) = 22),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  box text not null check (length(box) between 100 and 6000),
  device text not null check (length(device) <= 60),
  created_at timestamptz not null default now()
);
alter table public.qr_links enable row level security;
revoke all on public.qr_links from public, anon, authenticated;
grant all on public.qr_links to service_role;

create or replace function public.qr_put(link text, sealed text, dev text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not qr_can() then raise exception 'Nu ai permisiune'; end if;
  delete from qr_links where user_id = auth.uid() or created_at < now() - interval '2 minutes';
  insert into qr_links (id, user_id, box, device) values (link, auth.uid(), sealed, dev);
end $$;

-- Singura funcție deschisă și pentru cine nu e încă în cont: dispozitivul nou întreabă din 2 în 2 secunde. null = încă nimic.
create or replace function public.qr_take(secret text) returns text
language plpgsql security definer set search_path = public as $$
declare r qr_links; begin
  delete from qr_links
    where id = left(translate(encode(sha256(convert_to(secret, 'UTF8')), 'base64'), '+/', '-_'), 22)
      and created_at > now() - interval '2 minutes'
    returning * into r;
  if not found then return null; end if;
  perform notify_user(r.user_id, 'Dispozitiv nou conectat', r.device, '#/dispozitive');
  return r.box;
end $$;

-- Cele 30 de zile: not_after e respectat de Supabase Auth la reînnoirea sesiunii.
-- qr_limit: apelată de funcția „conectare”. qr_renew: același dispozitiv, după ce a scris parola (își limitează doar sesiunea lui).
create or replace function public.qr_limit(sid uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update auth.sessions set not_after = now() + interval '30 days' where id = sid and user_id = u;
  if not found then raise exception 'Sesiune negăsită'; end if;
  delete from qr_sessions where created_at < now() - interval '31 days';
  insert into qr_sessions (sid, user_id) values (sid, u);
end $$;
create or replace function public.qr_renew() returns void
language sql security definer set search_path = public as $$
  update auth.sessions set not_after = now() + interval '30 days'
    where id = (auth.jwt()->>'session_id')::uuid and user_id = auth.uid()
$$;
revoke execute on function public.qr_limit(uuid, uuid), public.qr_renew() from public, anon, authenticated;
grant execute on function public.qr_limit(uuid, uuid) to service_role;
grant execute on function public.qr_renew() to authenticated;

revoke execute on function public.qr_put(text, text, text), public.qr_take(text) from public, anon;
grant execute on function public.qr_put(text, text, text) to authenticated;
grant execute on function public.qr_take(text) to anon, authenticated;
