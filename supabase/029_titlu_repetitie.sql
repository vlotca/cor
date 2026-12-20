-- 029: repetiția mutată din anunț avea în titlu ziua și ora („Sâmbătă repetiție ora 10:00”), care apar deja în dată
update public.events set title = 'Repetiție' where kind = 'repetitie' and title ilike 'sâmbătă%repeti%';
