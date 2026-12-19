-- 026: anunțuri cu dată de expirare și anunțuri care se repetă
-- ends_at: după această dată anunțul dispare; cu repeat, sare la următoarea dată
alter table public.announcements add column if not exists ends_at timestamptz;
alter table public.announcements add column if not exists repeat text;
alter table public.announcements drop constraint if exists announcements_repeat_check;
alter table public.announcements add constraint announcements_repeat_check
  check (repeat is null or (ends_at is not null and repeat in ('saptamanal', '2saptamani', 'lunar')));
