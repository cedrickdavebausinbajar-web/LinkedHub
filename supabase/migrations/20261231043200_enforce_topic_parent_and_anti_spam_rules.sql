drop policy if exists "Group members can send topic messages" on public.group_topic_messages;
create policy "Group members can send topic messages"
on public.group_topic_messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and private.is_conversation_member(conversation_id)
  and (
    parent_id is null
    or exists (select 1 from public.group_topic_messages parent
      where parent.id = group_topic_messages.parent_id
        and parent.topic_id = group_topic_messages.topic_id
        and parent.conversation_id = group_topic_messages.conversation_id)
  )
  and exists (
    select 1 from public.group_topics t
    join public.conversations c on c.id = t.conversation_id
    left join public.conversation_group_settings gs on gs.conversation_id = c.id
    where t.id = group_topic_messages.topic_id
      and t.conversation_id = group_topic_messages.conversation_id
      and t.archived = false and c.is_group = true
      and coalesce(gs.send_messages,true)
      and not (coalesce(gs.moderation_settings -> 'banned_user_ids','[]'::jsonb) ? (select auth.uid())::text)
      and not exists (
        select 1 from jsonb_each(coalesce(gs.moderation_settings -> 'restrictions','{}'::jsonb)) restriction
        where restriction.key = (select auth.uid())::text
          and coalesce((restriction.value ->> 'until')::numeric,0) > extract(epoch from now()) * 1000
      )
      and (
        coalesce(gs.moderation_settings ->> 'slow_mode_seconds','0') !~ '^[0-9]+$'
        or (coalesce(gs.moderation_settings ->> 'slow_mode_seconds','0'))::integer <= 0
        or not exists (
          select 1 from public.group_topic_messages recent
          where recent.conversation_id = group_topic_messages.conversation_id
            and recent.sender_id = (select auth.uid())
            and recent.created_at > now() - make_interval(
              secs => least(3600,(gs.moderation_settings ->> 'slow_mode_seconds')::integer)
            )
        )
      )
      and (
        coalesce((gs.moderation_settings ->> 'anti_spam')::boolean,true) = false
        or (
          not exists (
            select 1 from public.group_topic_messages duplicate
            where duplicate.conversation_id = group_topic_messages.conversation_id
              and duplicate.sender_id = (select auth.uid())
              and duplicate.created_at > now() - interval '30 seconds'
              and lower(btrim(duplicate.content)) = lower(btrim(group_topic_messages.content))
          )
          and (
            select count(*) from public.group_topic_messages recent
            where recent.conversation_id = group_topic_messages.conversation_id
              and recent.sender_id = (select auth.uid())
              and recent.created_at > now() - interval '30 seconds'
          ) < 8
        )
      )
  )
);
