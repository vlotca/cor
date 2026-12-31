-- 040: când spațiul de fișiere ajunge la 80% din 1 GB, pozele vechi din chat se șterg, începând cu cele mai vechi,
-- până se coboară la 75%. Pozele din ultimele 30 de zile nu se ating; textul mesajului rămâne.
-- Aplicația unui dirijor cheamă funcția o dată pe zi: primește lista, șterge fișierele, apoi o cheamă din nou,
-- iar mesajele se curăță abia după ce fișierul lor chiar a dispărut.
create or replace function public.chat_old_photos() returns setof text
language plpgsql security definer set search_path = public as $$
declare maxim constant bigint := 1073741824; folosit bigint;
begin
  if auth.uid() is null then return; end if;
  select coalesce(sum((metadata->>'size')::bigint), 0) into folosit from storage.objects;
  if folosit = 0 then return; end if;

  -- fișierul nu mai există: mesajul fără text dispare, cel cu text rămâne fără poză
  delete from messages m
    where m.file_type like 'image/%' and m.file_path is not null and m.created_at < now() - interval '30 days' and is_leader(m.choir_id)
      and (case when m.enc is null then coalesce(trim(m.body), '') = '' else not m.has_text end)
      and not exists (select 1 from storage.objects o where o.bucket_id = 'chat' and o.name = m.file_path);
  update messages m set file_path = null, file_name = null, file_size = null, file_type = null
    where m.file_type like 'image/%' and m.file_path is not null and m.created_at < now() - interval '30 days' and is_leader(m.choir_id)
      and not exists (select 1 from storage.objects o where o.bucket_id = 'chat' and o.name = m.file_path);

  if folosit < maxim * 0.80 then return; end if;
  return query
  with poze as (
    select m.choir_id, m.file_path,
      sum((o.metadata->>'size')::bigint) over (order by m.created_at, m.id) - (o.metadata->>'size')::bigint as inainte
    from messages m join storage.objects o on o.bucket_id = 'chat' and o.name = m.file_path
    where m.file_type like 'image/%' and m.created_at < now() - interval '30 days'
  )
  select p.file_path from poze p where p.inainte < folosit - maxim * 0.75 and is_leader(p.choir_id) order by p.inainte limit 500;
end $$;
revoke execute on function public.chat_old_photos() from public, anon;
grant execute on function public.chat_old_photos() to authenticated;

-- Regula veche de 3 luni pentru audio și video nu mai e folosită
drop function if exists public.chat_expire_files(uuid);
