create or replace function public.request_group_join(p_invite_token text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,private,pg_temp as $$
declare v_user uuid := auth.uid(); v_group uuid; v_invite uuid; v_request uuid;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if p_invite_token is null or length(p_invite_token) < 32 then raise exception 'Invalid group invite'; end if;
 select i.id,i.conversation_id into v_invite,v_group
 from public.group_invites i join public.conversations c on c.id=i.conversation_id
 where i.token=p_invite_token and i.revoked_at is null and (i.expires_at is null or i.expires_at>now())
 and (i.use_limit is null or i.use_count<i.use_limit) and c.is_group
 for update of i;
 if v_group is null then raise exception 'This group invite is invalid, expired, or revoked'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_group::text || ':' || v_user::text,0));
 if exists(select 1 from public.conversation_members m where m.conversation_id=v_group and m.user_id=v_user) then
  raise exception 'You are already a group member';
 end if;
 select id into v_request from public.group_join_requests
 where conversation_id=v_group and user_id=v_user and status='pending' limit 1;
 if v_request is not null then return v_request; end if;
 insert into public.group_join_requests(conversation_id,user_id,invite_id)
 values(v_group,v_user,v_invite) returning id into v_request;
 update public.group_invites set use_count=use_count+1 where id=v_invite;
 return v_request;
end $$;
alter function public.create_group_invite(uuid,timestamptz,integer) set search_path = pg_catalog, public, private, pg_temp;
alter function public.revoke_group_invite(uuid) set search_path = pg_catalog, public, private, pg_temp;
alter function public.request_group_join(text) set search_path = pg_catalog, public, private, pg_temp;
alter function public.review_group_join_request(uuid,boolean) set search_path = pg_catalog, public, private, pg_temp;
alter function public.cancel_group_join_request(uuid) set search_path = pg_catalog, public, private, pg_temp;
revoke all on function public.request_group_join(text) from public,anon;
grant execute on function public.request_group_join(text) to authenticated;