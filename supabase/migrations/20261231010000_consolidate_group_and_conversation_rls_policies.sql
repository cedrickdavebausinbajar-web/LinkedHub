-- Consolidate equivalent RLS policies without changing their authorization rules.
drop policy if exists "Group owners can remove other members" on public.conversation_members;
drop policy if exists "Members can leave conversations" on public.conversation_members;
create policy "Members can leave or group owners remove members"
on public.conversation_members for delete to authenticated
using (
  user_id = (select auth.uid())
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

drop policy if exists "Conversation admins update conversation details" on public.conversations;
drop policy if exists "Group owners can transfer group ownership" on public.conversations;
create policy "Admins update details and owners transfer groups"
on public.conversations for update to authenticated
using (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversations.id
      and cm.user_id = (select auth.uid())
      and cm.role = 'admin'
  )
  or (is_group = true and created_by = (select auth.uid()))
)
with check (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversations.id
      and cm.user_id = (select auth.uid())
      and cm.role = 'admin'
  )
  or (
    is_group = true
    and exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = conversations.created_by
        and cm.role = 'admin'
    )
  )
);
