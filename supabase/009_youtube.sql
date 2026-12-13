-- 009: link YouTube la cântare (video încorporat în pagina cântării și în partitură).
-- Se rulează o dată în Supabase › SQL Editor. Se poate rula din nou fără probleme.
alter table public.songs add column if not exists youtube_url text check (length(youtube_url) <= 300);
