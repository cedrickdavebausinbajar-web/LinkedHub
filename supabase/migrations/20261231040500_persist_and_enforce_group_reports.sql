create table if not exists public.group_reports (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  topic_id text not null,
  message_id text not null,
  target_user_id uuid references auth.users(id) on delete set null,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null default 'Member report',
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  unique (conversation_id,message_id,reporter_id)
);
create index if not exists group_reports_conversation_status_created_idx
on public.group_reports (conversation_id,status,created_at desc);
alter table public.group_reports enable row level security;
revoke all on public.group_reports from anon, authenticated;
grant select,insert,update on public.group_reports to authenticated;
create policy "Members can report group messages" on public.group_reports for insert to authenticated
with check (reporter_id=(select auth.uid()) and private.is_conversation_member(conversation_id)
  and exists (select 1 from public.conversations c where c.id=conversation_id and c.is_group=true)
  and target_user_id is distinct from (select auth.uid()));
create policy "Group moderators can read reports" on public.group_reports for select to authenticated
using (exists (select 1 from public.conversations c where c.id=conversation_id and c.is_group=true
  and (c.created_by=(select auth.uid()) or (private.is_conversation_admin(c.id) and exists (
    select 1 from public.conversation_group_settings gs where gs.conversation_id=c.id
    and coalesce((gs.admin_permissions->>'manageReports')::boolean,true))))));
create policy "Group moderators can resolve reports" on public.group_reports for update to authenticated
using (exists (select 1 from public.conversations c where c.id=conversation_id and c.is_group=true
  and (c.created_by=(select auth.uid()) or (private.is_conversation_admin(c.id) and exists (
    select 1 from public.conversation_group_settings gs where gs.conversation_id=c.id
    and coalesce((gs.admin_permissions->>'manageReports')::boolean,true)))))
with check (status in ('open','resolved') and (status='open' or
  (resolved_by=(select auth.uid()) and resolved_at is not null))
  and exists (select 1 from public.conversations c where c.id=conversation_id and c.is_group=true
  and (c.created_by=(select auth.uid()) or (private.is_conversation_admin(c.id) and exists (
    select 1 from public.conversation_group_settings gs where gs.conversation_id=c.id
    and coalesce((gs.admin_permissions->>'manageReports')::boolean,true))))));
