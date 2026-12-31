create table if not exists public.group_topics (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 64),
  description text not null default '' check (char_length(description) <= 140),
  pinned boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists group_topics_conversation_created_idx on public.group_topics(conversation_id, created_at desc);

create table if not exists public.group_topic_messages (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.group_topics(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references public.group_topic_messages(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  pinned_at timestamptz,
  constraint group_topic_message_parent_not_self check (parent_id is null or parent_id <> id)
);
create index if not exists group_topic_messages_topic_created_idx on public.group_topic_messages(topic_id, created_at asc);
create index if not exists group_topic_messages_conversation_sender_created_idx on public.group_topic_messages(conversation_id, sender_id, created_at desc);
create index if not exists group_topic_messages_parent_id_idx on public.group_topic_messages(parent_id);

create table if not exists public.group_topic_reactions (
  message_id uuid not null references public.group_topic_messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','😮')),
  created_at timestamptz not null default now(),
  primary key(message_id, user_id, emoji)
);
create index if not exists group_topic_reactions_user_id_idx on public.group_topic_reactions(user_id);

alter table public.group_topics enable row level security;
alter table public.group_topic_messages enable row level security;
alter table public.group_topic_reactions enable row level security;

create policy "Group members can read topics" on public.group_topics for select to authenticated
using (private.is_conversation_member(conversation_id));

create policy "Group managers can create topics" on public.group_topics for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.conversations c
    where c.id = group_topics.conversation_id and c.is_group = true
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
);

create policy "Group managers can update topics" on public.group_topics for update to authenticated
using (
  exists (
    select 1 from public.conversations c
    where c.id = group_topics.conversation_id and c.is_group = true
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
)
with check (
  exists (
    select 1 from public.conversations c
    where c.id = group_topics.conversation_id and c.is_group = true
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
);

create policy "Group managers can delete topics" on public.group_topics for delete to authenticated
using (
  exists (
    select 1 from public.conversations c
    where c.id = group_topics.conversation_id and c.is_group = true
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
);

create policy "Group members can read topic messages" on public.group_topic_messages for select to authenticated
using (private.is_conversation_member(conversation_id));

create policy "Group members can send topic messages" on public.group_topic_messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and private.is_conversation_member(conversation_id)
  and exists (
    select 1 from public.group_topics t
    join public.conversations c on c.id = t.conversation_id
    left join public.conversation_group_settings gs on gs.conversation_id = c.id
    where t.id = group_topic_messages.topic_id
      and t.conversation_id = group_topic_messages.conversation_id
      and t.archived = false and c.is_group = true
      and coalesce(gs.send_messages, true)
      and not (coalesce(gs.moderation_settings -> 'banned_user_ids', '[]'::jsonb) ? (select auth.uid())::text)
      and not exists (
        select 1 from jsonb_each(coalesce(gs.moderation_settings -> 'restrictions', '{}'::jsonb)) restriction
        where restriction.key = (select auth.uid())::text
          and coalesce((restriction.value ->> 'until')::numeric, 0) > extract(epoch from now()) * 1000
      )
      and (
        coalesce(gs.moderation_settings ->> 'slow_mode_seconds', '0') !~ '^[0-9]+$'
        or (coalesce(gs.moderation_settings ->> 'slow_mode_seconds', '0'))::integer <= 0
        or not exists (
          select 1 from public.group_topic_messages recent
          where recent.conversation_id = group_topic_messages.conversation_id
            and recent.sender_id = (select auth.uid())
            and recent.created_at > now() - make_interval(
              secs => least(3600, (gs.moderation_settings ->> 'slow_mode_seconds')::integer)
            )
        )
      )
      and (
        coalesce((gs.moderation_settings ->> 'anti_spam')::boolean, true) = false
        or not exists (
          select 1 from public.group_topic_messages duplicate
          where duplicate.conversation_id = group_topic_messages.conversation_id
            and duplicate.sender_id = (select auth.uid())
            and duplicate.created_at > now() - interval '30 seconds'
            and lower(btrim(duplicate.content)) = lower(btrim(group_topic_messages.content))
        )
      )
  )
);

create policy "Authors and managers can edit topic messages" on public.group_topic_messages for update to authenticated
using (
  (sender_id = (select auth.uid()) and private.is_conversation_member(conversation_id))
  or exists (
    select 1 from public.conversations c
    where c.id = group_topic_messages.conversation_id
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
)
with check (
  private.is_conversation_member(conversation_id)
  and (
    sender_id = (select auth.uid())
    or exists (
      select 1 from public.conversations c
      where c.id = group_topic_messages.conversation_id
        and (c.created_by = (select auth.uid()) or (
          private.is_conversation_admin(c.id)
          and exists (select 1 from public.conversation_group_settings gs
            where gs.conversation_id = c.id
              and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
        ))
    )
  )
);

create policy "Authors and managers can delete topic messages" on public.group_topic_messages for delete to authenticated
using (
  (sender_id = (select auth.uid()) and private.is_conversation_member(conversation_id))
  or exists (
    select 1 from public.conversations c
    where c.id = group_topic_messages.conversation_id
      and (c.created_by = (select auth.uid()) or (
        private.is_conversation_admin(c.id)
        and exists (select 1 from public.conversation_group_settings gs
          where gs.conversation_id = c.id
            and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true))
      ))
  )
);

create policy "Group members can read topic reactions" on public.group_topic_reactions for select to authenticated
using (
  exists (select 1 from public.group_topic_messages m
    where m.id = group_topic_reactions.message_id
      and private.is_conversation_member(m.conversation_id))
);

create policy "Members can add own topic reactions" on public.group_topic_reactions for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.group_topic_messages m
    where m.id = group_topic_reactions.message_id
      and private.is_conversation_member(m.conversation_id))
);

create policy "Members can remove own topic reactions" on public.group_topic_reactions for delete to authenticated
using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_topics') then
      alter publication supabase_realtime add table public.group_topics;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_topic_messages') then
      alter publication supabase_realtime add table public.group_topic_messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_topic_reactions') then
      alter publication supabase_realtime add table public.group_topic_reactions;
    end if;
  end if;
end $$;
