revoke all on function public.is_channel_admin(uuid) from public, anon;
grant execute on function public.is_channel_admin(uuid) to authenticated;

drop policy if exists channels_create on public.channels;
create policy channels_create on public.channels for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists channels_update on public.channels;
create policy channels_update on public.channels for update to authenticated using (owner_id = (select auth.uid()) or public.is_channel_admin(id)) with check (owner_id = (select auth.uid()) or public.is_channel_admin(id));
drop policy if exists channels_delete on public.channels;
create policy channels_delete on public.channels for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists channel_members_read on public.channel_members;
create policy channel_members_read on public.channel_members for select to authenticated using (user_id = (select auth.uid()) or public.is_channel_admin(channel_id));
drop policy if exists channel_members_manage on public.channel_members;
drop policy if exists channel_members_subscribe on public.channel_members;
create policy channel_members_insert on public.channel_members for insert to authenticated with check ((user_id = (select auth.uid()) and role = 'member') or public.is_channel_admin(channel_id));
drop policy if exists channel_members_leave_or_manage on public.channel_members;
create policy channel_members_leave_or_manage on public.channel_members for delete to authenticated using (user_id = (select auth.uid()) or public.is_channel_admin(channel_id));
drop policy if exists channel_members_role_manage on public.channel_members;
create policy channel_members_role_manage on public.channel_members for update to authenticated using (public.is_channel_admin(channel_id)) with check (public.is_channel_admin(channel_id));

drop policy if exists channel_posts_create on public.channel_posts;
create policy channel_posts_create on public.channel_posts for insert to authenticated with check (author_id = (select auth.uid()) and public.is_channel_admin(channel_id));
drop policy if exists channel_posts_edit on public.channel_posts;
create policy channel_posts_edit on public.channel_posts for update to authenticated using (author_id = (select auth.uid()) or public.is_channel_admin(channel_id)) with check (author_id = (select auth.uid()) or public.is_channel_admin(channel_id));
drop policy if exists channel_posts_delete on public.channel_posts;
create policy channel_posts_delete on public.channel_posts for delete to authenticated using (author_id = (select auth.uid()) or public.is_channel_admin(channel_id));

drop policy if exists channel_comments_create on public.channel_comments;
create policy channel_comments_create on public.channel_comments for insert to authenticated with check (author_id = (select auth.uid()) and exists (select 1 from public.channel_posts p join public.channel_members m on m.channel_id = p.channel_id where p.id = channel_comments.post_id and m.user_id = (select auth.uid())));
drop policy if exists channel_comments_edit on public.channel_comments;
create policy channel_comments_edit on public.channel_comments for update to authenticated using (author_id = (select auth.uid()) or exists (select 1 from public.channel_posts p where p.id = channel_comments.post_id and public.is_channel_admin(p.channel_id))) with check (author_id = (select auth.uid()) or exists (select 1 from public.channel_posts p where p.id = channel_comments.post_id and public.is_channel_admin(p.channel_id)));
drop policy if exists channel_comments_delete on public.channel_comments;
create policy channel_comments_delete on public.channel_comments for delete to authenticated using (author_id = (select auth.uid()) or exists (select 1 from public.channel_posts p where p.id = channel_comments.post_id and public.is_channel_admin(p.channel_id)));
