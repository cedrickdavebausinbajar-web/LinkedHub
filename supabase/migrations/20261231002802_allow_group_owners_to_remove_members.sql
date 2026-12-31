create policy "Group owners can remove other members"
on public.conversation_members
for delete
to authenticated
using (
  user_id <> (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    where c.id = conversation_members.conversation_id
      and c.is_group = true
      and c.created_by = (select auth.uid())
  )
);
