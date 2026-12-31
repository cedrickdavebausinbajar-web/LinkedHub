create or replace function private.is_conversation_admin(p_conversation_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = (select auth.uid()) and cm.role = 'admin'
  );
$$;
revoke all on function private.is_conversation_admin(uuid) from public, anon;
grant execute on function private.is_conversation_admin(uuid) to authenticated;


drop policy if exists "Members can send messages as themselves" on public.messages;
create policy "Members can send messages as themselves"
on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and private.is_conversation_member(conversation_id)
  and exists (
    select 1 from public.conversations c
    left join public.conversation_group_settings gs on gs.conversation_id = c.id
    where c.id = messages.conversation_id
      and (c.is_group = false or (
        coalesce(gs.send_messages, true)
        and (messages.attachment_path is null or coalesce(gs.send_media, true))
      ))
  )
);
drop policy if exists "Group creators can add participants" on public.conversation_members;
create policy "Authorized group managers can add participants"
on public.conversation_members for insert to authenticated
with check (
  exists (
    select 1 from public.conversations c
    left join public.conversation_group_settings gs on gs.conversation_id = c.id
    where c.id = conversation_members.conversation_id and c.is_group = true
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and coalesce(gs.add_members, true)
        and coalesce((gs.admin_permissions ->> 'manageMembers')::boolean, true)
      ))
  )
);
drop policy if exists "Members leave only when not group owner; owners remove others" on public.conversation_members;
create policy "Members leave or authorized managers remove members"
on public.conversation_members for delete to authenticated
using (
  (conversation_members.user_id = (select auth.uid()) and not exists (
    select 1 from public.conversations c where c.id = conversation_members.conversation_id
      and c.is_group = true and c.created_by = (select auth.uid())
  ))
  or exists (
    select 1 from public.conversations c
    left join public.conversation_group_settings gs on gs.conversation_id = c.id
    where c.id = conversation_members.conversation_id and c.is_group = true
      and conversation_members.user_id <> c.created_by
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and coalesce((gs.admin_permissions ->> 'manageMembers')::boolean, true)
        and conversation_members.role <> 'admin'
      ))
  )
);
