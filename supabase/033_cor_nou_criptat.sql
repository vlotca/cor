-- 033: orice cor nou pornește cu chatul criptat, fără buton. Se rulează o dată în Supabase › SQL Editor, după 032. Se poate rula din nou.
-- (Dacă rulezi din nou 032, rulează apoi și 033.)
-- • Într-un cor fără niciun mesaj, primul membru care deschide aplicația creează cheia; ceilalți și administratorul general o primesc de la el.
-- • Până există cheia, un cor gol nu primește mesaje necriptate.
-- • Corurile vechi, cu mesaje necriptate, rămân ca înainte până la butonul „Criptează chatul”.

create or replace function public.chat_state(c uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e int; begin
  if not is_member(c) then raise exception 'Nu ai permisiune'; end if;
  select coalesce(max(epoch), 0) into e from chat_epochs where choir_id = c;
  return jsonb_build_object(
    'epoch', e,
    'empty', not exists (select 1 from messages where choir_id = c),
    'stale', coalesce((select stale from chat_epochs where choir_id = c and epoch = e), false),
    'total', (select count(*) from members where choir_id = c and status = 'activ'),
    'ready', (select count(*) from members m join chat_identity i using (user_id) where m.choir_id = c and m.status = 'activ'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', i.user_id, 'pub', i.pub,
        'has', (select coalesce(jsonb_agg(k.epoch), '[]') from chat_keys k where k.choir_id = c and k.user_id = i.user_id)))
      from chat_identity i where trg_chat_can(c, i.user_id)), '[]'));
end $$;

-- Prima cheie: de oricine din cor dacă nu există încă mesaje; altfel doar de administratorul general
create or replace function public.chat_new_epoch(c uuid, e int, k_chk text, keys jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(c) or (e = 1 and not is_super() and exists (select 1 from messages where choir_id = c)) then raise exception 'Nu ai permisiune'; end if;
  perform pg_advisory_xact_lock(hashtext('chat' || c));
  if e <> (select coalesce(max(epoch), 0) + 1 from chat_epochs where choir_id = c) then return false; end if;
  insert into chat_epochs (choir_id, epoch, chk) values (c, e, k_chk);
  perform chat_put_keys(c, keys);
  if not exists (select 1 from chat_keys where choir_id = c and epoch = e and user_id = auth.uid()) then
    raise exception 'Lipsește cheia ta';
  end if;
  return true;
end $$;

create or replace function public.trg_message_enc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.enc is null then
    if (tg_op = 'INSERT' or new.body is distinct from old.body)
       and (exists (select 1 from chat_epochs where choir_id = new.choir_id)
            or not exists (select 1 from messages where choir_id = new.choir_id)) then
      raise exception 'Chatul e criptat acum. Închide și deschide din nou aplicația.';
    end if;
  elsif not exists (select 1 from chat_epochs where choir_id = new.choir_id and epoch = new.enc) then
    raise exception 'Cheie necunoscută';
  end if;
  return new;
end $$;
