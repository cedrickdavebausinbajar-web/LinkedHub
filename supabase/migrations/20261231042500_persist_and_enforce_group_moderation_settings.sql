alter table public.conversation_group_settings
  add column if not exists moderation_settings jsonb not null
  default '{"slow_mode_seconds":0,"anti_spam":true,"rules":"","welcome_message":"","banned_user_ids":[]}'::jsonb;

alter table public.conversation_group_settings
  drop constraint if exists conversation_group_settings_moderation_settings_object_check;
alter table public.conversation_group_settings
  add constraint conversation_group_settings_moderation_settings_object_check
  check (jsonb_typeof(moderation_settings) = 'object');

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
      and (
        c.is_group = false
        or (
          coalesce(gs.send_messages, true)
          and ((messages.attachment_path is null) or coalesce(gs.send_media, true))
          and not (
            coalesce(gs.moderation_settings -> 'banned_user_ids', '[]'::jsonb)
            ? (select auth.uid())::text
          )
          and (
            coalesce(gs.moderation_settings ->> 'slow_mode_seconds', '0') !~ '^[0-9]+$'
            or (coalesce(gs.moderation_settings ->> 'slow_mode_seconds', '0'))::integer <= 0
            or not exists (
              select 1 from public.messages recent
              where recent.conversation_id = messages.conversation_id
                and recent.sender_id = (select auth.uid())
                and recent.created_at > now() - make_interval(
                  secs => least(3600, (gs.moderation_settings ->> 'slow_mode_seconds')::integer)
                )
            )
          )
          and (
            coalesce((gs.moderation_settings ->> 'anti_spam')::boolean, true) = false
            or nullif(btrim(messages.content), '') is null
            or (
              not exists (
                select 1 from public.messages duplicate
                where duplicate.conversation_id = messages.conversation_id
                  and duplicate.sender_id = (select auth.uid())
                  and duplicate.created_at > now() - interval '30 seconds'
                  and lower(btrim(duplicate.content)) = lower(btrim(messages.content))
              )
              and (
                select count(*) from public.messages recent
                where recent.conversation_id = messages.conversation_id
                  and recent.sender_id = (select auth.uid())
                  and recent.created_at > now() - interval '30 seconds'
              ) < 8
            )
          )
        )
      )
  )
);
