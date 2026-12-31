-- Prevent direct conversations from being expanded or mutated through client-side table writes.
-- Direct-message creation remains available through the authenticated atomic RPC.
drop policy if exists "Conversation creators can add participants" on public.conversation_members;
create policy "Group creators can add participants"
on public.conversation_members
for insert
to authenticated
with check (
  exists (
    select 1
    from public.conversations c
    where c.id = conversation_members.conversation_id
      and c.is_group = true
      and c.created_by = (select auth.uid())
  )
);

drop policy if exists "Admins update details and owners transfer groups" on public.conversations;
create policy "Group admins update details and owners transfer groups"
on public.conversations
for update
to authenticated
using (
  is_group = true
  and (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = (select auth.uid())
        and cm.role = 'admin'
    )
    or created_by = (select auth.uid())
  )
)
with check (
  is_group = true
  and (
    exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = (select auth.uid())
        and cm.role = 'admin'
    )
    or exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = conversations.created_by
        and cm.role = 'admin'
    )
  )
);
