create table if not exists public.group_announcements (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  scheduled_for timestamptz,
  published_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint group_announcements_state_check check (
    (cancelled_at is not null and published_at is null)
    or (cancelled_at is null and (published_at is not null or scheduled_for is not null))
  )
);

create index if not exists group_announcements_conversation_created_idx
  on public.group_announcements (conversation_id, created_at desc);
create index if not exists group_announcements_due_idx
  on public.group_announcements (scheduled_for)
  where published_at is null and cancelled_at is null;

alter table public.group_announcements enable row level security;

create policy "Group members can read published announcements"
on public.group_announcements for select to authenticated
using (
  private.is_conversation_member(conversation_id)
  and (
    published_at is not null
    or exists (
      select 1 from public.conversations c
      where c.id = group_announcements.conversation_id
        and c.is_group = true
        and (
          c.created_by = (select auth.uid())
          or (
            private.is_conversation_admin(c.id)
            and exists (
              select 1 from public.conversation_group_settings gs
              where gs.conversation_id = c.id
                and coalesce((gs.admin_permissions ->> 'manageAnnouncements')::boolean, true)
            )
          )
        )
    )
  )
);

create policy "Group announcement managers can publish"
on public.group_announcements for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.conversations c
    where c.id = group_announcements.conversation_id
      and c.is_group = true
      and (
        c.created_by = (select auth.uid())
        or (
          private.is_conversation_admin(c.id)
          and exists (
            select 1 from public.conversation_group_settings gs
            where gs.conversation_id = c.id
              and coalesce((gs.admin_permissions ->> 'manageAnnouncements')::boolean, true)
          )
        )
      )
  )
);

create policy "Group announcement managers can update"
on public.group_announcements for update to authenticated
using (
  exists (
    select 1 from public.conversations c
    where c.id = group_announcements.conversation_id
      and c.is_group = true
      and (
        c.created_by = (select auth.uid())
        or (
          private.is_conversation_admin(c.id)
          and exists (
            select 1 from public.conversation_group_settings gs
            where gs.conversation_id = c.id
              and coalesce((gs.admin_permissions ->> 'manageAnnouncements')::boolean, true)
          )
        )
      )
  )
)
with check (
  exists (
    select 1 from public.conversations c
    where c.id = group_announcements.conversation_id
      and c.is_group = true
      and (
        c.created_by = (select auth.uid())
        or (
          private.is_conversation_admin(c.id)
          and exists (
            select 1 from public.conversation_group_settings gs
            where gs.conversation_id = c.id
              and coalesce((gs.admin_permissions ->> 'manageAnnouncements')::boolean, true)
          )
        )
      )
  )
);

create or replace function public.publish_due_group_announcements(p_conversation_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  published_count integer;
begin
  if auth.uid() is null or not private.is_conversation_member(p_conversation_id) then
    raise exception 'You must be a group member to publish due announcements';
  end if;

  update public.group_announcements
     set published_at = coalesce(scheduled_for, now()),
         updated_at = now()
   where conversation_id = p_conversation_id
     and scheduled_for is not null
     and scheduled_for <= now()
     and published_at is null
     and cancelled_at is null;

  get diagnostics published_count = row_count;
  return published_count;
end;
$$;

revoke all on function public.publish_due_group_announcements(uuid) from public, anon;
grant execute on function public.publish_due_group_announcements(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'group_announcements'
     ) then
    alter publication supabase_realtime add table public.group_announcements;
  end if;
end $$;
