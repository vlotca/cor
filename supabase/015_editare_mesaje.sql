-- 015: fiecare își poate edita propriile mesaje din chat (apare „editat”)
alter table public.messages add column if not exists edited_at timestamptz;

grant update (body) on public.messages to authenticated;

drop policy if exists msg_update on public.messages;
create policy msg_update on public.messages for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- La editare se schimbă doar textul; restul rămâne ca înainte
create or replace function public.trg_message_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id; new.choir_id := old.choir_id; new.channel := old.channel;
  new.user_id := old.user_id; new.name := old.name; new.created_at := old.created_at;
  new.body := trim(new.body);
  new.edited_at := case when new.body is distinct from old.body then now() else old.edited_at end;
  return new;
end $$;
revoke execute on function public.trg_message_edit() from public, anon, authenticated;
drop trigger if exists message_edit on public.messages;
create trigger message_edit before update on public.messages for each row execute function trg_message_edit();
