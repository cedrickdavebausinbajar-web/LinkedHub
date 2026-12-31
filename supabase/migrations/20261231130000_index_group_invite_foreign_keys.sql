create index if not exists group_invites_created_by_idx
  on public.group_invites(created_by);
create index if not exists group_join_requests_decided_by_idx
  on public.group_join_requests(decided_by);
create index if not exists group_join_requests_invite_id_idx
  on public.group_join_requests(invite_id);
create index if not exists group_join_requests_user_id_idx
  on public.group_join_requests(user_id);