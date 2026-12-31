revoke update on public.group_topic_messages from public, anon, authenticated;
grant update(content, edited_at) on public.group_topic_messages to authenticated;

create or replace function public.set_group_topic_message_pin(p_message_id uuid,p_pinned boolean)
returns void language plpgsql security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare group_id uuid; group_owner uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select m.conversation_id,c.created_by into group_id,group_owner
 from public.group_topic_messages m join public.conversations c on c.id=m.conversation_id
 where m.id=p_message_id and c.is_group=true;
 if group_id is null then raise exception 'Topic message not found'; end if;
 if group_owner<>auth.uid() and not (private.is_conversation_admin(group_id) and exists(
  select 1 from public.conversation_group_settings gs where gs.conversation_id=group_id
  and coalesce((gs.admin_permissions->>'manageSettings')::boolean,true)
 )) then raise exception 'You do not have permission to pin topic messages'; end if;
 update public.group_topic_messages set pinned_at=case when p_pinned then now() else null end where id=p_message_id;
end;
$$;
revoke all on function public.set_group_topic_message_pin(uuid,boolean) from public,anon;
grant execute on function public.set_group_topic_message_pin(uuid,boolean) to authenticated;

drop policy if exists "Authors and managers can edit topic messages" on public.group_topic_messages;
create policy "Authors and managers can edit topic messages" on public.group_topic_messages for update to authenticated
using (
 (sender_id=(select auth.uid()) and private.is_conversation_member(conversation_id))
 or exists(select 1 from public.conversations c where c.id=group_topic_messages.conversation_id
  and (c.created_by=(select auth.uid()) or (private.is_conversation_admin(c.id) and exists(
   select 1 from public.conversation_group_settings gs where gs.conversation_id=c.id
   and coalesce((gs.admin_permissions->>'manageSettings')::boolean,true))))
 )
)
with check (
 private.is_conversation_member(conversation_id)
 and exists(select 1 from public.group_topics t where t.id=group_topic_messages.topic_id and t.conversation_id=group_topic_messages.conversation_id)
 and (sender_id=(select auth.uid()) or exists(select 1 from public.conversations c
  where c.id=group_topic_messages.conversation_id and (c.created_by=(select auth.uid()) or
   (private.is_conversation_admin(c.id) and exists(select 1 from public.conversation_group_settings gs
    where gs.conversation_id=c.id and coalesce((gs.admin_permissions->>'manageSettings')::boolean,true))))))
);
