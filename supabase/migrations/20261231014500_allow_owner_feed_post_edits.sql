-- Allow authenticated authors to edit only their own Feed post body.
drop policy if exists "Users update their own feed posts" on public.feed_posts;
create policy "Users update their own feed posts"
  on public.feed_posts
  for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
