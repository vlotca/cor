-- 034: intrare pe alt dispozitiv cu cod QR. Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
-- • Dispozitivul nou arată un QR cu o cheie publică de unică folosință. Telefonul conectat îl scanează, confirmă și lasă aici
--   un plic închis cu acea cheie (intrarea în cont și cheia chatului). Serverul nu îl poate deschide.
-- • Pe dispozitivul nou intrarea ține 30 de zile; apoi serverul o închide și se cere parola.
-- • Plicul se ia o singură dată, în 2 minute, cu codul de 6 cifre arătat pe telefon. La 5 coduri greșite dispare.

create table if not exists public.qr_links (
  id text primary key check (length(id) = 22),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  box text not null check (length(box) between 100 and 6000),
  device text not null check (length(device) <= 60),
  tries int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.qr_links enable row level security;
revoke all on public.qr_links from public, anon, authenticated;
grant all on public.qr_links to service_role;

create or replace function public.qr_put(link text, pin text, sealed text, dev text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not mfa_ok() then raise exception 'Nu ai permisiune'; end if;
  delete from qr_links where user_id = auth.uid() or created_at < now() - interval '2 minutes';
  insert into qr_links (id, user_id, code, box, device) values (link, auth.uid(), pin, sealed, dev);
end $$;

-- Singura funcție deschisă și pentru cine nu e încă în cont. Nu dă eroare la cod greșit: ar anula numărarea încercărilor.
create or replace function public.qr_take(link text, pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r qr_links; begin
  delete from qr_links where created_at < now() - interval '2 minutes';
  select * into r from qr_links where id = link for update;
  if not found then return jsonb_build_object('error', 'none'); end if;
  if r.code is distinct from pin then
    if r.tries >= 4 then
      delete from qr_links where id = link;
      return jsonb_build_object('error', 'none');
    end if;
    update qr_links set tries = tries + 1 where id = link;
    return jsonb_build_object('error', 'code');
  end if;
  delete from qr_links where id = link;
  perform notify_user(r.user_id, 'Dispozitiv nou conectat', r.device, '#/dispozitive');
  return jsonb_build_object('box', r.box);
end $$;

-- Cele 30 de zile: not_after e respectat de Supabase Auth la reînnoirea sesiunii.
-- qr_limit: apelată de funcția „conectare”. qr_renew: același dispozitiv, după ce a scris parola (își limitează doar sesiunea lui).
create or replace function public.qr_limit(sid uuid, u uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update auth.sessions set not_after = now() + interval '30 days' where id = sid and user_id = u;
  if not found then raise exception 'Sesiune negăsită'; end if;
end $$;
create or replace function public.qr_renew() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform qr_limit((auth.jwt()->>'session_id')::uuid, auth.uid());
end $$;
revoke execute on function public.qr_limit(uuid, uuid), public.qr_renew() from public, anon, authenticated;
grant execute on function public.qr_limit(uuid, uuid) to service_role;
grant execute on function public.qr_renew() to authenticated;

revoke execute on function public.qr_put(text, text, text, text), public.qr_take(text, text) from public, anon;
grant execute on function public.qr_put(text, text, text, text) to authenticated;
grant execute on function public.qr_take(text, text) to anon, authenticated;
