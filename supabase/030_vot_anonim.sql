-- 030: voturi anonime. Fiecare își vede doar votul lui; numele celor care au votat le vede doar adminul.
drop policy if exists vote_read on public.poll_votes;
create policy vote_read on public.poll_votes for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from announcements x where x.id = announcement_id and is_admin(x.choir_id)));

create or replace function public.poll_results(a uuid) returns table (option int, user_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select v.option,
    case when v.user_id = auth.uid() or is_admin(x.choir_id) then v.user_id end,
    case when is_admin(x.choir_id) then coalesce(m.name, 'Administrator') end
  from poll_votes v join announcements x on x.id = v.announcement_id
  left join members m on m.choir_id = x.choir_id and m.user_id = v.user_id
  where v.announcement_id = a and is_member(x.choir_id)
  order by v.created_at
$$;
revoke execute on function public.poll_results(uuid) from public, anon;
grant execute on function public.poll_results(uuid) to authenticated;
