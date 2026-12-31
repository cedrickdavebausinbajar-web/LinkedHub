
create table if not exists public.conversation_group_settings (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  send_messages boolean not null default true,
  send_media boolean not null default true,
  add_members boolean not null default true,
  change_info boolean not null default true,
  admin_permissions jsonb not null default '{"manageMembers":true,"manageReports":true,"manageSettings":true,"manageAnnouncements":true}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint conversation_group_settings_admin_permissions_object
    check (jsonb_typeof(admin_permissions) = 'object')
);
insert into public.conversation_group_settings (conversation_id)
select id from public.conversations where is_group = true
on conflict (conversation_id) do nothing;
alter table public.conversation_group_settings enable row level security;
revoke all on public.conversation_group_settings from anon, authenticated;
grant select, insert, update on public.conversation_group_settings to authenticated;
create policy "Group members can read group settings"
on public.conversation_group_settings for select to authenticated
using (private.is_conversation_member(conversation_id));
create policy "Group owners can create group settings"
on public.conversation_group_settings for insert to authenticated
with check (exists (select 1 from public.conversations c
  where c.id = conversation_id and c.is_group = true and c.created_by = (select auth.uid())));
create policy "Group owners can update group settings"
on public.conversation_group_settings for update to authenticated
using (exists (select 1 from public.conversations c
  where c.id = conversation_id and c.is_group = true and c.created_by = (select auth.uid())))
with check (exists (select 1 from public.conversations c
  where c.id = conversation_id and c.is_group = true and c.created_by = (select auth.uid())));
