-- 016: mesajele altora se pot doar ascunde pentru tine; ștergerea definitivă doar la mesajele proprii
create table if not exists public.message_hidden (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  primary key (user_id, message_id)
);
alter table public.message_hidden enable row level security;
revoke all on public.message_hidden from anon;
grant select, insert, delete on public.message_hidden to authenticated;
grant all on public.message_hidden to service_role;

drop policy if exists mh_own on public.message_hidden;
create policy mh_own on public.message_hidden for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ștergere pentru toți: doar autorul
drop policy if exists msg_delete on public.messages;
create policy msg_delete on public.messages for delete to authenticated
  using (user_id = auth.uid());
