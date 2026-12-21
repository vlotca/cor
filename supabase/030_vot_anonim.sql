-- 030: voturi anonime. Fiecare își vede doar votul lui; ceilalți văd doar numărul de voturi.
drop policy if exists vote_read on public.poll_votes;
create policy vote_read on public.poll_votes for select to authenticated
  using (user_id = auth.uid());

create or replace function public.poll_results(a uuid) returns table (option int, user_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select v.option, case when v.user_id = auth.uid() then v.user_id end, null::text
  from poll_votes v join announcements x on x.id = v.announcement_id
  where v.announcement_id = a and is_member(x.choir_id)
  order by v.created_at
$$;
revoke execute on function public.poll_results(uuid) from public, anon;
grant execute on function public.poll_results(uuid) to authenticated;
