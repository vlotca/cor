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
