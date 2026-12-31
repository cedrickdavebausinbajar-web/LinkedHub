alter table public.conversation_group_settings
  alter column moderation_settings set default
  '{"slow_mode_seconds":0,"anti_spam":true,"rules":"","welcome_message":"","banned_user_ids":[],"restrictions":{}}'::jsonb;

create or replace function public.update_group_moderation_settings(
  p_conversation_id uuid,
  p_settings jsonb
)
returns void language plpgsql security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare actor uuid := auth.uid(); is_owner boolean; slow_seconds integer; existing_settings jsonb;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_settings) <> 'object' then raise exception 'Invalid moderation settings'; end if;
  if jsonb_typeof(p_settings -> 'anti_spam') <> 'boolean' then raise exception 'Anti-spam setting must be true or false'; end if;
  if coalesce(p_settings ->> 'slow_mode_seconds','0') !~ '^[0-9]+$' then raise exception 'Slow mode must be between 0 and 3600 seconds'; end if;
  slow_seconds := coalesce((p_settings ->> 'slow_mode_seconds')::integer,0);
  if slow_seconds < 0 or slow_seconds > 3600 then raise exception 'Slow mode must be between 0 and 3600 seconds'; end if;
  select c.created_by = actor into is_owner from public.conversations c where c.id = p_conversation_id and c.is_group = true;
  if is_owner is null then raise exception 'Group not found'; end if;
  if not is_owner and not (
    private.is_conversation_admin(p_conversation_id)
    and exists (select 1 from public.conversation_group_settings gs where gs.conversation_id = p_conversation_id and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean,true))
  ) then raise exception 'You do not have permission to manage group settings'; end if;
  select moderation_settings into existing_settings from public.conversation_group_settings where conversation_id = p_conversation_id;
  insert into public.conversation_group_settings(conversation_id,moderation_settings)
  values (p_conversation_id,jsonb_set(jsonb_set(p_settings,'{banned_user_ids}',coalesce(existing_settings -> 'banned_user_ids','[]'::jsonb),true),'{restrictions}',coalesce(existing_settings -> 'restrictions','{}'::jsonb),true))
  on conflict (conversation_id) do update set moderation_settings = jsonb_set(jsonb_set(excluded.moderation_settings,'{banned_user_ids}',coalesce(public.conversation_group_settings.moderation_settings -> 'banned_user_ids','[]'::jsonb),true),'{restrictions}',coalesce(public.conversation_group_settings.moderation_settings -> 'restrictions','{}'::jsonb),true),updated_at=now();
end;
$$;

create or replace function public.set_group_member_restriction(
  p_conversation_id uuid,p_user_id uuid,p_until_ms bigint,p_reason text default 'Temporary mute'
)
returns void language plpgsql security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare actor uuid := auth.uid(); group_owner uuid; target_role text; current_settings jsonb; current_restrictions jsonb;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select c.created_by into group_owner from public.conversations c where c.id=p_conversation_id and c.is_group=true;
  if group_owner is null then raise exception 'Group not found'; end if;
  if p_user_id=group_owner then raise exception 'The group owner cannot be muted'; end if;
  select cm.role into target_role from public.conversation_members cm where cm.conversation_id=p_conversation_id and cm.user_id=p_user_id;
  if p_until_ms is not null and target_role is null then raise exception 'Target member is not in this group'; end if;
  if target_role='admin' and actor<>group_owner then raise exception 'Only the group owner can mute an administrator'; end if;
  if actor<>group_owner and not (private.is_conversation_admin(p_conversation_id) and exists(select 1 from public.conversation_group_settings gs where gs.conversation_id=p_conversation_id and coalesce((gs.admin_permissions ->> 'manageMembers')::boolean,true))) then
    raise exception 'You do not have permission to manage members';
  end if;
  select moderation_settings into current_settings from public.conversation_group_settings where conversation_id=p_conversation_id;
  current_restrictions:=coalesce(current_settings -> 'restrictions','{}'::jsonb);
  if p_until_ms is null then current_restrictions:=current_restrictions-p_user_id::text;
  else
    if p_until_ms <= (extract(epoch from now())*1000)::bigint then raise exception 'Mute expiry must be in the future'; end if;
    current_restrictions:=jsonb_set(current_restrictions,array[p_user_id::text],jsonb_build_object('until',p_until_ms,'reason',left(coalesce(p_reason,'Temporary mute'),200)),true);
  end if;
  insert into public.conversation_group_settings(conversation_id,moderation_settings)
  values(p_conversation_id,jsonb_build_object('slow_mode_seconds',0,'anti_spam',true,'rules','','welcome_message','','banned_user_ids','[]'::jsonb,'restrictions',current_restrictions))
  on conflict(conversation_id) do update set moderation_settings=jsonb_set(coalesce(public.conversation_group_settings.moderation_settings,'{}'::jsonb),'{restrictions}',current_restrictions,true),updated_at=now();
end;
$$;

drop policy if exists "Members can send messages as themselves" on public.messages;
create policy "Members can send messages as themselves" on public.messages for insert to authenticated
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
          coalesce(gs.send_messages,true)
          and ((messages.attachment_path is null) or coalesce(gs.send_media,true))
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
              select 1 from public.messages recent
              where recent.conversation_id = messages.conversation_id
                and recent.sender_id = (select auth.uid())
                and recent.created_at > now() - make_interval(
                  secs => least(3600,(gs.moderation_settings ->> 'slow_mode_seconds')::integer)
                )
            )
          )
          and (
            coalesce((gs.moderation_settings ->> 'anti_spam')::boolean,true) = false
            or nullif(btrim(messages.content),'') is null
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

revoke all on function public.update_group_moderation_settings(uuid,jsonb) from public,anon;
revoke all on function public.set_group_member_ban(uuid,uuid,boolean) from public,anon;
revoke all on function public.set_group_member_restriction(uuid,uuid,bigint,text) from public,anon;
grant execute on function public.update_group_moderation_settings(uuid,jsonb) to authenticated;
grant execute on function public.set_group_member_ban(uuid,uuid,boolean) to authenticated;
grant execute on function public.set_group_member_restriction(uuid,uuid,bigint,text) to authenticated;
