create or replace function public.update_group_moderation_settings(
  p_conversation_id uuid,
  p_settings jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  actor uuid := auth.uid();
  is_owner boolean;
  slow_seconds integer;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(p_settings) <> 'object' then raise exception 'Invalid moderation settings'; end if;
  if jsonb_typeof(p_settings -> 'anti_spam') <> 'boolean' then
    raise exception 'Anti-spam setting must be true or false';
  end if;
  if coalesce(p_settings ->> 'slow_mode_seconds','0') !~ '^[0-9]+$' then
    raise exception 'Slow mode must be between 0 and 3600 seconds';
  end if;
  slow_seconds := coalesce((p_settings ->> 'slow_mode_seconds')::integer,0);
  if slow_seconds < 0 or slow_seconds > 3600 then
    raise exception 'Slow mode must be between 0 and 3600 seconds';
  end if;
  if jsonb_typeof(coalesce(p_settings -> 'banned_user_ids','[]'::jsonb)) <> 'array' then
    raise exception 'Invalid banned member list';
  end if;
  select c.created_by = actor into is_owner
  from public.conversations c
  where c.id = p_conversation_id and c.is_group = true;
  if is_owner is null then raise exception 'Group not found'; end if;
  if not is_owner and not (
    private.is_conversation_admin(p_conversation_id)
    and exists (
      select 1 from public.conversation_group_settings gs
      where gs.conversation_id = p_conversation_id
        and coalesce((gs.admin_permissions ->> 'manageSettings')::boolean, true)
    )
  ) then raise exception 'You do not have permission to manage group settings'; end if;

  insert into public.conversation_group_settings(conversation_id, moderation_settings)
  values (p_conversation_id, p_settings)
  on conflict (conversation_id) do update
    set moderation_settings = jsonb_set(
      excluded.moderation_settings,
      '{banned_user_ids}',
      coalesce(public.conversation_group_settings.moderation_settings -> 'banned_user_ids','[]'::jsonb),
      true
    ), updated_at = now();
end;
$$;

create or replace function public.set_group_member_ban(
  p_conversation_id uuid,
  p_user_id uuid,
  p_banned boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  actor uuid := auth.uid();
  group_owner uuid;
  target_role text;
  current_bans jsonb;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select c.created_by into group_owner
  from public.conversations c
  where c.id = p_conversation_id and c.is_group = true;
  if group_owner is null then raise exception 'Group not found'; end if;
  if p_user_id = group_owner then raise exception 'The group owner cannot be banned'; end if;
  select cm.role into target_role from public.conversation_members cm
  where cm.conversation_id = p_conversation_id and cm.user_id = p_user_id;
  if p_banned and target_role is null then raise exception 'Target member is not in this group'; end if;
  if target_role = 'admin' and actor <> group_owner then
    raise exception 'Only the group owner can ban an administrator';
  end if;
  if actor <> group_owner and not (
    private.is_conversation_admin(p_conversation_id)
    and exists (
      select 1 from public.conversation_group_settings gs
      where gs.conversation_id = p_conversation_id
        and coalesce((gs.admin_permissions ->> 'manageMembers')::boolean, true)
    )
  ) then raise exception 'You do not have permission to manage members'; end if;

  select coalesce(moderation_settings -> 'banned_user_ids','[]'::jsonb)
    into current_bans from public.conversation_group_settings
  where conversation_id = p_conversation_id;
  current_bans := coalesce(current_bans,'[]'::jsonb);
  if p_banned then
    if not (current_bans ? p_user_id::text) then
      current_bans := current_bans || jsonb_build_array(p_user_id::text);
    end if;
  else
    select coalesce(jsonb_agg(banned.value),'[]'::jsonb) into current_bans
    from jsonb_array_elements_text(current_bans) as banned(value)
    where banned.value <> p_user_id::text;
  end if;
  insert into public.conversation_group_settings(conversation_id,moderation_settings)
  values (p_conversation_id,jsonb_build_object(
    'slow_mode_seconds',0,'anti_spam',true,'rules','','welcome_message','',
    'banned_user_ids',current_bans
  ))
  on conflict (conversation_id) do update
    set moderation_settings = jsonb_set(
      coalesce(public.conversation_group_settings.moderation_settings,'{}'::jsonb),
      '{banned_user_ids}', current_bans, true
    ), updated_at = now();
end;
$$;

revoke all on function public.update_group_moderation_settings(uuid,jsonb) from public, anon;
revoke all on function public.set_group_member_ban(uuid,uuid,boolean) from public, anon;
grant execute on function public.update_group_moderation_settings(uuid,jsonb) to authenticated;
grant execute on function public.set_group_member_ban(uuid,uuid,boolean) to authenticated;
