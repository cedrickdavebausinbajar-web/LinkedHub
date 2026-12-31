-- Prevent a group owner from leaving before transferring ownership.
drop policy if exists "Members can leave or group owners remove members" on public.conversation_members;
create policy "Members leave only when not group owner; owners remove others"
on public.conversation_members for delete to authenticated
using (
  (
    user_id = (select auth.uid())
    and not exists (
      select 1 from public.conversations c
      where c.id = conversation_members.conversation_id
        and c.is_group = true
        and c.created_by = (select auth.uid())
    )
  )
  or (
    user_id <> (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_members.conversation_id
        and c.is_group = true
        and c.created_by = (select auth.uid())
    )
  )
);
