-- ═══════════════════════════════════════════════════════════════
-- Cor: baza de date (Supabase). Se rulează O SINGURĂ DATĂ, întreg,
-- în Supabase › SQL Editor › New query › lipești tot › Run.
-- Totul e legat de un „cor” (choir_id), ca să putem avea mai multe coruri mai târziu.
-- ═══════════════════════════════════════════════════════════════

create extension if not exists pg_net;

-- ─── Tabele ───
create table if not exists public.choirs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  join_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  choir_id uuid not null references public.choirs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 2 and 60),
  voice text not null default 'S' check (voice in ('S', 'A', 'T', 'B')),
  role text not null default 'corist' check (role in ('admin', 'dirijor', 'corist')),
  status text not null default 'asteptare' check (status in ('activ', 'asteptare')),
  created_at timestamptz not null default now(),
  primary key (choir_id, user_id)
);
create index if not exists members_user on public.members(user_id);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  choir_id uuid not null references public.choirs(id) on delete cascade,
  kind text not null default 'repetitie' check (kind in ('repetitie', 'serviciu', 'concert', 'altul')),
  title text not null check (length(title) between 2 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz,
  place text check (length(place) <= 150),
  notes text check (length(notes) <= 2000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists events_choir_date on public.events(choir_id, starts_at);

create table if not exists public.attendance (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('da', 'nu', 'poate')),
  note text check (length(note) <= 200),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  choir_id uuid not null references public.choirs(id) on delete cascade,
  title text not null check (length(title) between 1 and 150),
  number text check (length(number) <= 20),            -- nr. din imnar, opțional
  author text check (length(author) <= 150),
  lyrics text check (length(lyrics) <= 20000),
  song_key text check (length(song_key) <= 20),        -- tonalitate, ex. „Sol major”
  start_notes jsonb not null default '{}'::jsonb,      -- ex. {"S":"D5","A":"B4","T":"G3","B":"G2"}
  pdf_path text,                                       -- fișier în bucket-ul „cor”
  tags text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists songs_choir on public.songs(choir_id, title);

create table if not exists public.song_audio (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs(id) on delete cascade,
  voice text not null check (voice in ('S', 'A', 'T', 'B', 'toate')),
  path text not null,
  created_at timestamptz not null default now(),
  unique (song_id, voice)
);

create table if not exists public.event_songs (
  event_id uuid not null references public.events(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  position int not null default 0,
  primary key (event_id, song_id)
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  choir_id uuid not null references public.choirs(id) on delete cascade,
  title text not null check (length(title) between 2 and 120),
  body text check (length(body) <= 3000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ann_choir on public.announcements(choir_id, created_at desc);

create table if not exists public.push_subscriptions (
  endpoint text primary key check (
    endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Setări interne (nu se văd din aplicație): push_url și push_secret
create table if not exists public.app_secrets (key text primary key, value text not null);

-- Permisiuni de bază (proiectele noi Supabase nu le mai dau automat). Cine ce vede o decid regulile RLS de mai jos.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.events, public.attendance, public.songs, public.song_audio,
  public.event_songs, public.announcements, public.push_subscriptions to authenticated;
grant select, delete on public.members to authenticated;
grant all on all tables in schema public to service_role;

-- ─── Funcții de ajutor (cine ce poate) ───
-- Verificare în 2 pași: dacă userul a activat-o, trebuie să fi introdus codul (aal2)
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ')
$$;
create or replace function public.is_leader(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role in ('admin', 'dirijor'))
$$;
create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role = 'admin')
$$;

-- ─── Reguli de acces (RLS) ───
alter table public.choirs enable row level security;
alter table public.members enable row level security;
alter table public.events enable row level security;
alter table public.attendance enable row level security;
alter table public.songs enable row level security;
alter table public.song_audio enable row level security;
alter table public.event_songs enable row level security;
alter table public.announcements enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
revoke all on all tables in schema public from anon;

-- Corul: îl văd membrii (și cei în așteptare, ca să vadă numele). Codul de intrare doar liderii (prin funcție).
drop policy if exists choirs_read on public.choirs;
create policy choirs_read on public.choirs for select to authenticated
  using (exists (select 1 from members m where m.choir_id = choirs.id and m.user_id = auth.uid()));
drop policy if exists choirs_update on public.choirs;
create policy choirs_update on public.choirs for update to authenticated using (is_admin(id)) with check (is_admin(id));
revoke select, update on public.choirs from authenticated;
grant select (id, name, created_at) on public.choirs to authenticated;
grant update (name) on public.choirs to authenticated;

-- Membri: se văd între ei; fiecare își schimbă numele și vocea; adminul schimbă rol/status.
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (user_id = auth.uid() or is_member(choir_id));
drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated
  using (user_id = auth.uid() or is_admin(choir_id));
revoke insert, update on public.members from authenticated;
grant update (name, voice) on public.members to authenticated;

-- Evenimente: le văd membrii, le scriu dirijorii/adminii.
drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated using (is_member(choir_id));
drop policy if exists events_write on public.events;
create policy events_write on public.events for all to authenticated using (is_leader(choir_id)) with check (is_leader(choir_id));

-- Prezență: o văd membrii corului; fiecare o scrie doar pe a lui.
drop policy if exists att_read on public.attendance;
create policy att_read on public.attendance for select to authenticated
  using (exists (select 1 from events e where e.id = event_id and is_member(e.choir_id)));
drop policy if exists att_write on public.attendance;
create policy att_write on public.attendance for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from events e where e.id = event_id and is_member(e.choir_id)));

-- Cântări și audio: le văd membrii, le scriu liderii.
drop policy if exists songs_read on public.songs;
create policy songs_read on public.songs for select to authenticated using (is_member(choir_id));
drop policy if exists songs_write on public.songs;
create policy songs_write on public.songs for all to authenticated using (is_leader(choir_id)) with check (is_leader(choir_id));

drop policy if exists audio_read on public.song_audio;
create policy audio_read on public.song_audio for select to authenticated
  using (exists (select 1 from songs s where s.id = song_id and is_member(s.choir_id)));
drop policy if exists audio_write on public.song_audio;
create policy audio_write on public.song_audio for all to authenticated
  using (exists (select 1 from songs s where s.id = song_id and is_leader(s.choir_id)))
  with check (exists (select 1 from songs s where s.id = song_id and is_leader(s.choir_id)));

drop policy if exists es_read on public.event_songs;
create policy es_read on public.event_songs for select to authenticated
  using (exists (select 1 from events e where e.id = event_id and is_member(e.choir_id)));
drop policy if exists es_write on public.event_songs;
create policy es_write on public.event_songs for all to authenticated
  using (exists (select 1 from events e join songs s on s.id = song_id where e.id = event_id and is_leader(e.choir_id) and s.choir_id = e.choir_id))
  with check (exists (select 1 from events e join songs s on s.id = song_id where e.id = event_id and is_leader(e.choir_id) and s.choir_id = e.choir_id));

-- Anunțuri: le văd membrii, le scriu liderii.
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select to authenticated using (is_member(choir_id));
drop policy if exists ann_write on public.announcements;
create policy ann_write on public.announcements for all to authenticated using (is_leader(choir_id)) with check (is_leader(choir_id));

-- Push: fiecare doar abonamentele lui.
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ─── Funcții apelate din aplicație ───

-- Corurile mele (cu rolul și statusul meu)
create or replace function public.my_choirs() returns table (
  choir_id uuid, choir_name text, name text, voice text, role text, status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, m.name, m.voice, m.role, m.status
  from members m join choirs c on c.id = m.choir_id
  where m.user_id = auth.uid() order by m.created_at
$$;

-- Creez un cor nou: devin admin. Maxim 2 coruri create de fiecare (anti-abuz).
create or replace function public.create_choir(cname text, my_name text, my_voice text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  if (select count(*) from choirs where created_by = auth.uid()) >= 2 then
    raise exception 'Ai creat deja numărul maxim de coruri';
  end if;
  insert into choirs (name, created_by) values (trim(cname), auth.uid()) returning id into cid;
  insert into members (choir_id, user_id, name, voice, role, status)
    values (cid, auth.uid(), trim(my_name), my_voice, 'admin', 'activ');
  return cid;
end $$;

-- Intru într-un cor cu codul primit de la dirijor: rămân „în așteptare” până mă aprobă un admin.
create or replace function public.join_choir(code text, my_name text, my_voice text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  select id, name into cid, cname from choirs where join_code = upper(trim(code));
  if cid is null then raise exception 'Cod greșit. Cere-l din nou dirijorului.'; end if;
  insert into members (choir_id, user_id, name, voice)
    values (cid, auth.uid(), trim(my_name), my_voice)
    on conflict (choir_id, user_id) do nothing;
  perform notify_leaders(cid, 'Cerere nouă în cor', trim(my_name) || ' vrea să intre în ' || cname, '#/membri');
  return cid;
end $$;

-- Codul de intrare (doar liderii îl văd) și schimbarea lui
create or replace function public.choir_code(c uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_leader(c) then raise exception 'Nu ai permisiune'; end if;
  return (select join_code from choirs where id = c);
end $$;
create or replace function public.new_choir_code(c uuid) returns text
language plpgsql security definer set search_path = public as $$
declare k text := upper(substr(md5(random()::text), 1, 6));
begin
  if not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  update choirs set join_code = k where id = c;
  return k;
end $$;

-- Adminul aprobă membri și le schimbă rolul
create or replace function public.set_member(c uuid, uid uuid, new_role text, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  if new_role not in ('admin', 'dirijor', 'corist') or new_status not in ('activ', 'asteptare') then
    raise exception 'Valoare greșită';
  end if;
  if uid = auth.uid() and new_role <> 'admin'
     and (select count(*) from members where choir_id = c and role = 'admin' and status = 'activ') <= 1 then
    raise exception 'Ești singurul admin: numește alt admin înainte';
  end if;
  update members set role = new_role, status = new_status where choir_id = c and user_id = uid;
  if new_status = 'activ' then
    perform notify_user(uid, 'Bun venit în cor!', 'Ai fost acceptat. Deschide aplicația.', '#/');
  end if;
end $$;

-- Șterg contul meu
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  if exists (select 1 from members m where m.user_id = auth.uid() and m.role = 'admin' and m.status = 'activ'
             and (select count(*) from members x where x.choir_id = m.choir_id and x.role = 'admin' and x.status = 'activ') = 1
             and (select count(*) from members x where x.choir_id = m.choir_id) > 1) then
    raise exception 'Ești singurul admin al corului: numește alt admin înainte';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ─── Notificări push ───
create or replace function public.notify_user(uid uuid, title text, body text, url text) returns void
language plpgsql security definer set search_path = public as $$
declare purl text; psecret text;
begin
  select value into purl from app_secrets where key = 'push_url';
  select value into psecret from app_secrets where key = 'push_secret';
  if purl is null or uid is null then return; end if;
  if not exists (select 1 from push_subscriptions where user_id = uid) then return; end if;
  perform net.http_post(url := purl,
    body := jsonb_build_object('user_ids', jsonb_build_array(uid), 'title', title, 'body', body, 'url', url),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', psecret));
exception when others then
  raise warning 'notify_user: %', sqlerrm; -- o notificare eșuată nu strică operația
end $$;

-- Tot corul (activi), mai puțin cel care a scris
create or replace function public.notify_choir(c uuid, title text, body text, url text) returns void
language plpgsql security definer set search_path = public as $$
declare purl text; psecret text; ids jsonb;
begin
  select value into purl from app_secrets where key = 'push_url';
  select value into psecret from app_secrets where key = 'push_secret';
  if purl is null then return; end if;
  select coalesce(jsonb_agg(distinct m.user_id), '[]'::jsonb) into ids
    from members m join push_subscriptions p on p.user_id = m.user_id
    where m.choir_id = c and m.status = 'activ' and m.user_id is distinct from auth.uid();
  if jsonb_array_length(ids) = 0 then return; end if;
  perform net.http_post(url := purl,
    body := jsonb_build_object('user_ids', ids, 'title', title, 'body', body, 'url', url),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', psecret));
exception when others then
  raise warning 'notify_choir: %', sqlerrm;
end $$;

create or replace function public.notify_leaders(c uuid, title text, body text, url text) returns void
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select user_id from members where choir_id = c and status = 'activ' and role in ('admin', 'dirijor') loop
    perform notify_user(m.user_id, title, body, url);
  end loop;
end $$;

create or replace function public.trg_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_choir(new.choir_id, '📢 ' || new.title, coalesce(left(new.body, 140), ''), '#/anunturi');
  return new;
end $$;
drop trigger if exists announcement_push on public.announcements;
create trigger announcement_push after insert on public.announcements for each row execute function trg_announcement();

create or replace function public.trg_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_choir(new.choir_id, '🗓️ ' || new.title,
    to_char(new.starts_at at time zone 'Europe/Madrid', 'DD.MM HH24:MI') || coalesce(' · ' || new.place, '') || '. Confirmă dacă vii.',
    '#/eveniment/' || new.id);
  return new;
end $$;
drop trigger if exists event_push on public.events;
create trigger event_push after insert on public.events for each row execute function trg_event();

-- Funcțiile interne nu se pot apela din aplicație
revoke execute on function public.notify_user(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_choir(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_leaders(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.trg_announcement() from public, anon, authenticated;
revoke execute on function public.trg_event() from public, anon, authenticated;
-- Cele publice: doar utilizatori logați
revoke execute on function public.is_member(uuid), public.is_leader(uuid), public.is_admin(uuid),
  public.my_choirs(), public.create_choir(text, text, text), public.join_choir(text, text, text),
  public.choir_code(uuid), public.new_choir_code(uuid), public.set_member(uuid, uuid, text, text),
  public.delete_my_account() from public, anon;
grant execute on function public.is_member(uuid), public.is_leader(uuid), public.is_admin(uuid),
  public.my_choirs(), public.create_choir(text, text, text), public.join_choir(text, text, text),
  public.choir_code(uuid), public.new_choir_code(uuid), public.set_member(uuid, uuid, text, text),
  public.delete_my_account() to authenticated;

-- ─── Fișiere (PDF partituri și audio pe voci) ───
-- Bucket privat „cor”. Calea: <choir_id>/<song_id>/<fișier>. Max 25 MB, doar PDF și audio.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cor', 'cor', false, 26214400,
  array['application/pdf', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists cor_read on storage.objects;
create policy cor_read on storage.objects for select to authenticated
  using (bucket_id = 'cor' and is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists cor_insert on storage.objects;
create policy cor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cor' and is_leader(((storage.foldername(name))[1])::uuid));
drop policy if exists cor_update on storage.objects;
create policy cor_update on storage.objects for update to authenticated
  using (bucket_id = 'cor' and is_leader(((storage.foldername(name))[1])::uuid));
drop policy if exists cor_delete on storage.objects;
create policy cor_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cor' and is_leader(((storage.foldername(name))[1])::uuid));

-- ═══ Faza 2: adnotări pe partitură ═══
-- Se rulează o dată în SQL Editor (e inclus și la finalul schema.sql pentru instalări noi).
-- Vizibilitate: 'toti' = tot corul (le scriu doar dirijorii/adminii), 'voce' = doar vocea respectivă, 'eu' = doar autorul.

create table if not exists public.annotations (
  id uuid primary key default gen_random_uuid(),
  choir_id uuid not null references public.choirs(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  page int not null check (page between 1 and 500),
  scope text not null check (scope in ('toti', 'voce', 'eu')),
  voice text check (voice in ('S', 'A', 'T', 'B')),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('pen', 'highlight', 'text')),
  color text not null default '#d92d20' check (color ~ '^#[0-9a-fA-F]{6}$'),
  data jsonb not null check (pg_column_size(data) < 20000),
  created_at timestamptz not null default now(),
  check ((scope = 'voce') = (voice is not null))
);
create index if not exists ann_song on public.annotations(song_id, page);

-- Vocea mea în corul dat
create or replace function public.my_voice(c uuid) returns text
language sql stable security definer set search_path = public as $$
  select voice from members where choir_id = c and user_id = auth.uid() and status = 'activ'
$$;
revoke execute on function public.my_voice(uuid) from public, anon;
grant execute on function public.my_voice(uuid) to authenticated;

alter table public.annotations enable row level security;
grant select, insert, delete on public.annotations to authenticated;
grant all on public.annotations to service_role;

drop policy if exists annot_read on public.annotations;
create policy annot_read on public.annotations for select to authenticated using (
  is_member(choir_id) and (
    scope = 'toti'
    or user_id = auth.uid()
    or (scope = 'voce' and (voice = my_voice(choir_id) or is_leader(choir_id)))
  ));

drop policy if exists annot_insert on public.annotations;
create policy annot_insert on public.annotations for insert to authenticated with check (
  user_id = auth.uid()
  and is_member(choir_id)
  and exists (select 1 from songs s where s.id = song_id and s.choir_id = annotations.choir_id)
  and (
    scope = 'eu'
    or (scope = 'voce' and (voice = my_voice(choir_id) or is_leader(choir_id)))
    or (scope = 'toti' and is_leader(choir_id))
  )
  -- anti-abuz: maxim 2000 adnotări pe cântare de la fiecare
  and (select count(*) from public.annotations a where a.song_id = annotations.song_id and a.user_id = auth.uid()) < 2000
);

drop policy if exists annot_delete on public.annotations;
create policy annot_delete on public.annotations for delete to authenticated
  using (user_id = auth.uid() or is_leader(choir_id));

-- ═══ Verificare în 2 pași (2FA, cod din aplicație tip Google Authenticator) ═══
-- Opțională pentru fiecare utilizator. Dacă cineva a activat-o, baza de date îi cere
-- codul (nivel aal2) ca să vadă sau să scrie ceva în cor. Se poate rula de mai multe ori.

create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Toate regulile de acces trec prin aceste funcții, deci le adăugăm verificarea aici
create or replace function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ')
$$;
create or replace function public.is_leader(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role in ('admin', 'dirijor'))
$$;
create or replace function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from members where choir_id = c and user_id = auth.uid() and status = 'activ' and role = 'admin')
$$;
create or replace function public.my_choirs() returns table (
  choir_id uuid, choir_name text, name text, voice text, role text, status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, m.name, m.voice, m.role, m.status
  from members m join choirs c on c.id = m.choir_id
  where m.user_id = auth.uid() and mfa_ok() order by m.created_at
$$;

-- Rânduri proprii (prezență, profil în cor, abonamente push) cer și ele codul
drop policy if exists mfa on public.members;
create policy mfa on public.members as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());
drop policy if exists mfa on public.attendance;
create policy mfa on public.attendance as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());
drop policy if exists mfa on public.push_subscriptions;
create policy mfa on public.push_subscriptions as restrictive for all to authenticated using (mfa_ok()) with check (mfa_ok());

-- ═══ Admin principal ═══
-- Fiecare cor are un singur admin principal (owner_id): doar el numește sau scoate adminii secundari
-- și poate preda rolul de admin principal altui admin. Adminii secundari acceptă membri, pun
-- dirijori/coriști, adaugă partituri și evenimente, dar nu se pot atinge de alți admini.
-- Se poate rula de mai multe ori.

alter table public.choirs add column if not exists owner_id uuid references auth.users(id) on delete set null;
update public.choirs set owner_id = created_by where owner_id is null;
grant select (owner_id) on public.choirs to authenticated;

create or replace function public.is_owner(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (select 1 from choirs where id = c and owner_id = auth.uid())
$$;
revoke execute on function public.is_owner(uuid) from public, anon;
grant execute on function public.is_owner(uuid) to authenticated;

-- Corul nou: cine îl creează e admin principal
create or replace function public.trg_choir_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.owner_id := coalesce(new.owner_id, new.created_by);
  return new;
end $$;
revoke execute on function public.trg_choir_owner() from public, anon, authenticated;
drop trigger if exists choir_owner on public.choirs;
create trigger choir_owner before insert on public.choirs for each row execute function trg_choir_owner();

-- Schimbare rol / acceptare
create or replace function public.set_member(c uuid, uid uuid, new_role text, new_status text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; cur_status text; owner uuid;
begin
  if not is_admin(c) then raise exception 'Nu ai permisiune'; end if;
  if new_role not in ('admin', 'dirijor', 'corist') or new_status not in ('activ', 'asteptare') then
    raise exception 'Valoare greșită';
  end if;
  select role, status into cur, cur_status from members where choir_id = c and user_id = uid;
  if cur is null then raise exception 'Membrul nu există'; end if;
  select owner_id into owner from choirs where id = c;
  if uid = owner then raise exception 'Adminul principal nu poate fi schimbat (doar predat de el)'; end if;
  if (cur = 'admin' or new_role = 'admin') and not is_owner(c) then
    raise exception 'Doar adminul principal numește sau scoate admini';
  end if;
  update members set role = new_role, status = new_status where choir_id = c and user_id = uid;
  if new_status = 'activ' and cur_status <> 'activ' then
    perform notify_user(uid, 'Bun venit în cor!', 'Ai fost acceptat. Deschide aplicația.', '#/');
  elsif new_status = 'activ' and new_role <> cur and new_role <> 'corist' then
    perform notify_user(uid, 'Rol nou în cor',
      'Ai fost numit dirijor.', '#/');
  end if;
end $$;

-- Predau rolul de admin principal altui admin
create or replace function public.transfer_owner(c uuid, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(c) then raise exception 'Doar adminul principal poate preda rolul'; end if;
  if not exists (select 1 from members where choir_id = c and user_id = uid and role = 'admin' and status = 'activ') then
    raise exception 'Fă-l întâi admin';
  end if;
  update choirs set owner_id = uid where id = c;
end $$;
revoke execute on function public.transfer_owner(uuid, uuid) from public, anon;
grant execute on function public.transfer_owner(uuid, uuid) to authenticated;

-- Scoaterea din cor: oricine pleacă singur (în afară de adminul principal);
-- adminii scot coriști și dirijori; doar adminul principal scoate admini.
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated using (
  user_id <> coalesce((select owner_id from choirs where id = choir_id), '00000000-0000-0000-0000-000000000000')
  and (user_id = auth.uid() or (is_admin(choir_id) and role <> 'admin') or is_owner(choir_id))
);

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  if exists (select 1 from choirs c where c.owner_id = auth.uid()
             and (select count(*) from members x where x.choir_id = c.id) > 1) then
    raise exception 'Ești adminul principal: predă întâi rolul altui admin (din Membri)';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ─── Cod ales de adminul principal (006) ───
create or replace function public.set_choir_code(c uuid, code text) returns text
language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(code));
begin
  if not is_owner(c) then raise exception 'Doar adminul principal schimbă codul'; end if;
  if k !~ '^[A-Z0-9]{4,8}$' then raise exception 'Codul: 4–8 litere sau cifre, fără spații'; end if;
  if exists (select 1 from choirs where join_code = k and id <> c) then raise exception 'Codul e deja folosit de alt cor'; end if;
  update choirs set join_code = k where id = c;
  return k;
end $$;
revoke execute on function public.set_choir_code(uuid, text) from public, anon;
grant execute on function public.set_choir_code(uuid, text) to authenticated;

-- ═══ Propuneri de cântări de la coriști (007) ═══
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

-- ═══ Cod fix (008) ═══
revoke execute on function public.new_choir_code(uuid) from authenticated;
do $$ begin
  revoke execute on function public.set_choir_code(uuid, text) from authenticated;
exception when undefined_function then null; end $$;

-- 009: link YouTube la cântare
alter table public.songs add column if not exists youtube_url text check (length(youtube_url) <= 300);
-- 010: codul corului Emaus Madrid devine EMAUS-MAD (fix). La intrare, cratima și spațiile nu contează
-- (EMAUS-MAD, emausmad, Emaus Mad merg toate). Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou.
update public.choirs set join_code = 'EMAUS-MAD' where join_code in ('EMSMAD', 'EMAUS-MAD') or (select count(*) from public.choirs) = 1;

create or replace function public.join_choir(code text, my_name text, my_voice text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text;
begin
  if auth.uid() is null then raise exception 'Trebuie să intri în cont'; end if;
  if not mfa_ok() then raise exception 'Lipsește codul de verificare'; end if;
  select id, name into cid, cname from choirs
    where regexp_replace(upper(join_code), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(code, '')), '[^A-Z0-9]', '', 'g')
    limit 1;
  if cid is null then raise exception 'Cod greșit. Cere-l din nou dirijorului.'; end if;
  insert into members (choir_id, user_id, name, voice)
    values (cid, auth.uid(), trim(my_name), my_voice)
    on conflict (choir_id, user_id) do nothing;
  perform notify_leaders(cid, 'Cerere nouă în cor', trim(my_name) || ' vrea să intre în ' || cname, '#/membri');
  return cid;
end $$;

create or replace function public.choir_code(c uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(c) then raise exception 'Nu ai permisiune'; end if;
  return (select join_code from choirs where id = c);
end $$;

-- ═══ 011 ═══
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
