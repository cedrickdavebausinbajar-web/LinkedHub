create or replace function public.review_group_join_request(p_request_id uuid,p_approve boolean)
returns boolean language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_user uuid := auth.uid(); v_group uuid; v_member uuid; v_status text;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 select conversation_id,user_id,status into v_group,v_member,v_status from public.group_join_requests where id=p_request_id for update;
 if v_group is null then raise exception 'Join request not found'; end if;
 if not exists(select 1 from public.conversations c where c.id=v_group and c.is_group and
   (c.created_by=v_user or private.is_conversation_admin(c.id))) then
   raise exception 'Only group managers can review requests';
 end if;
 if v_status <> 'pending' then raise exception 'Join request is no longer pending'; end if;
 if p_approve then
   if exists(select 1 from public.conversation_group_settings gs
     where gs.conversation_id=v_group and coalesce(gs.moderation_settings->'banned_user_ids','[]'::jsonb) ? v_member::text) then
     raise exception 'This user is banned from the group';
   end if;
   insert into public.conversation_members(conversation_id,user_id,role)
   values(v_group,v_member,'member') on conflict(conversation_id,user_id) do nothing;
 end if;
 update public.group_join_requests set status=case when p_approve then 'approved' else 'declined' end,
  decided_at=now(),decided_by=v_user where id=p_request_id;
 return true;
end $$;
revoke all on function public.review_group_join_request(uuid,boolean) from public,anon;
grant execute on function public.review_group_join_request(uuid,boolean) to authenticated;