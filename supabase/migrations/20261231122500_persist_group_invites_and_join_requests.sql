create table if not exists public.group_invites (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 token text not null unique,
 created_at timestamptz not null default now(),
 expires_at timestamptz,
 revoked_at timestamptz,
 use_limit integer,
 use_count integer not null default 0,
 constraint group_invites_use_limit_check check (use_limit is null or use_limit > 0),
 constraint group_invites_use_count_check check (use_count >= 0)
);
create index if not exists group_invites_conversation_created_idx on public.group_invites(conversation_id, created_at desc);
create table if not exists public.group_join_requests (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 invite_id uuid references public.group_invites(id) on delete set null,
 status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references auth.users(id) on delete set null,
 unique (conversation_id,user_id,id)
);
create unique index if not exists group_join_requests_one_pending_idx on public.group_join_requests(conversation_id,user_id) where status='pending';
create index if not exists group_join_requests_group_status_idx on public.group_join_requests(conversation_id,status,created_at desc);
alter table public.group_invites enable row level security;
alter table public.group_join_requests enable row level security;
drop policy if exists group_invites_admin_read on public.group_invites;
create policy group_invites_admin_read on public.group_invites for select to authenticated using (
 exists(select 1 from public.conversations c where c.id=conversation_id and c.is_group and
 (c.created_by=(select auth.uid()) or private.is_conversation_admin(c.id)))
);
drop policy if exists group_join_requests_participant_read on public.group_join_requests;
create policy group_join_requests_participant_read on public.group_join_requests for select to authenticated using (
 user_id=(select auth.uid()) or exists(select 1 from public.conversations c where c.id=conversation_id and c.is_group and
 (c.created_by=(select auth.uid()) or private.is_conversation_admin(c.id)))
);
grant select on public.group_invites, public.group_join_requests to authenticated;
revoke all on public.group_invites, public.group_join_requests from anon;
revoke insert, update, delete on public.group_invites, public.group_join_requests from authenticated;
create or replace function public.create_group_invite(p_conversation_id uuid, p_expires_at timestamptz default null, p_use_limit integer default null)
returns table(invite_id uuid, invite_token text, expires_at timestamptz)
language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_user uuid := auth.uid(); v_token text;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if p_use_limit is not null and p_use_limit < 1 then raise exception 'Use limit must be positive'; end if;
 if p_expires_at is not null and p_expires_at <= now() then raise exception 'Expiry must be in the future'; end if;
 if not exists(select 1 from public.conversations c where c.id=p_conversation_id and c.is_group
   and (c.created_by=v_user or private.is_conversation_admin(c.id))) then
   raise exception 'Only group managers can create invites';
 end if;
 v_token := encode(gen_random_bytes(24),'hex');
 insert into public.group_invites(conversation_id,created_by,token,expires_at,use_limit)
 values(p_conversation_id,v_user,v_token,p_expires_at,p_use_limit)
 returning id, token, group_invites.expires_at into invite_id,invite_token,expires_at;
 return next;
end $$;
create or replace function public.revoke_group_invite(p_invite_id uuid)
returns boolean language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_user uuid := auth.uid(); v_group uuid;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 select conversation_id into v_group from public.group_invites where id=p_invite_id;
 if v_group is null then return false; end if;
 if not exists(select 1 from public.conversations c where c.id=v_group and c.is_group
  and (c.created_by=v_user or private.is_conversation_admin(c.id))) then
  raise exception 'Only group managers can revoke invites';
 end if;
 update public.group_invites set revoked_at=coalesce(revoked_at,now()) where id=p_invite_id;
 return true;
end $$;
create or replace function public.request_group_join(p_invite_token text)
returns uuid language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_user uuid := auth.uid(); v_group uuid; v_invite uuid; v_request uuid;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if p_invite_token is null or length(p_invite_token) < 32 then raise exception 'Invalid group invite'; end if;
 select i.id,i.conversation_id into v_invite,v_group
 from public.group_invites i join public.conversations c on c.id=i.conversation_id
 where i.token=p_invite_token and i.revoked_at is null and (i.expires_at is null or i.expires_at>now())
 and (i.use_limit is null or i.use_count<i.use_limit) and c.is_group;
 if v_group is null then raise exception 'This group invite is invalid, expired, or revoked'; end if;
 if exists(select 1 from public.conversation_members m where m.conversation_id=v_group and m.user_id=v_user) then
  raise exception 'You are already a group member';
 end if;
 if exists(select 1 from public.group_join_requests r where r.conversation_id=v_group and r.user_id=v_user and r.status='pending') then
  select id into v_request from public.group_join_requests where conversation_id=v_group and user_id=v_user and status='pending';
  return v_request;
 end if;
 insert into public.group_join_requests(conversation_id,user_id,invite_id) values(v_group,v_user,v_invite) returning id into v_request;
 update public.group_invites set use_count=use_count+1 where id=v_invite;
 return v_request;
end $$;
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
   insert into public.conversation_members(conversation_id,user_id,role)
   values(v_group,v_member,'member') on conflict(conversation_id,user_id) do nothing;
 end if;
 update public.group_join_requests set status=case when p_approve then 'approved' else 'declined' end,
  decided_at=now(),decided_by=v_user where id=p_request_id;
 return true;
end $$;
create or replace function public.cancel_group_join_request(p_request_id uuid)
returns boolean language plpgsql security definer set search_path=public,private,pg_temp as $$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 update public.group_join_requests set status='cancelled',decided_at=now(),decided_by=v_user
 where id=p_request_id and user_id=v_user and status='pending';
 return found;
end $$;
revoke all on function public.create_group_invite(uuid,timestamptz,integer) from public,anon;
revoke all on function public.revoke_group_invite(uuid) from public,anon;
revoke all on function public.request_group_join(text) from public,anon;
revoke all on function public.review_group_join_request(uuid,boolean) from public,anon;
revoke all on function public.cancel_group_join_request(uuid) from public,anon;
grant execute on function public.create_group_invite(uuid,timestamptz,integer) to authenticated;
grant execute on function public.revoke_group_invite(uuid) to authenticated;
grant execute on function public.request_group_join(text) to authenticated;
grant execute on function public.review_group_join_request(uuid,boolean) to authenticated;
grant execute on function public.cancel_group_join_request(uuid) to authenticated;
do $$ begin alter publication supabase_realtime add table public.group_invites; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.group_join_requests; exception when duplicate_object then null; end $$;