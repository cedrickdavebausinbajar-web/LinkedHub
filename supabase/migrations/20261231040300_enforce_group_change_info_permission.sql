drop policy if exists "Group admins update details and owners transfer groups" on public.conversations;
create policy "Group admins update details and owners transfer groups"
on public.conversations for update to authenticated
using (
  is_group = true
  and (
    created_by = (select auth.uid())
    or (
      private.is_conversation_admin(id)
      and exists (
        select 1 from public.conversation_group_settings gs
        where gs.conversation_id = conversations.id
          and gs.change_info = true
          and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true)
      )
    )
  )
)
with check (
  is_group = true
  and (
    created_by = (select auth.uid())
    or exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = conversations.id
        and cm.user_id = conversations.created_by
        and cm.role = 'admin'
    )
  )
);
