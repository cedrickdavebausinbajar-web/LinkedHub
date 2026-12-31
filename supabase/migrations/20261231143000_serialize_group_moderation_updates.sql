-- Serialize moderation JSON updates so simultaneous admin actions cannot overwrite
-- another administrator's ban or restriction changes.
CREATE OR REPLACE FUNCTION public.set_group_member_ban(
  p_conversation_id uuid,
  p_user_id uuid,
  p_banned boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  actor uuid := auth.uid();
  group_owner uuid;
  target_role text;
  current_settings jsonb;
  current_bans jsonb;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT c.created_by INTO group_owner
  FROM public.conversations c
  WHERE c.id = p_conversation_id AND c.is_group = true;

  IF group_owner IS NULL THEN RAISE EXCEPTION 'Group not found'; END IF;
  IF p_user_id = group_owner THEN RAISE EXCEPTION 'The group owner cannot be banned'; END IF;

  SELECT cm.role INTO target_role
  FROM public.conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_user_id;

  IF p_banned AND target_role IS NULL THEN
    RAISE EXCEPTION 'Target member is not in this group';
  END IF;

  IF target_role = 'admin' AND actor <> group_owner THEN
    RAISE EXCEPTION 'Only the group owner can ban an administrator';
  END IF;

  IF actor <> group_owner AND NOT (
    private.is_conversation_admin(p_conversation_id)
    AND EXISTS (
      SELECT 1 FROM public.conversation_group_settings gs
      WHERE gs.conversation_id = p_conversation_id
        AND COALESCE((gs.admin_permissions ->> 'manageMembers')::boolean, true)
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to manage members';
  END IF;

  INSERT INTO public.conversation_group_settings(conversation_id)
  VALUES (p_conversation_id)
  ON CONFLICT (conversation_id) DO NOTHING;

  SELECT gs.moderation_settings INTO current_settings
  FROM public.conversation_group_settings gs
  WHERE gs.conversation_id = p_conversation_id
  FOR UPDATE;

  current_bans := COALESCE(current_settings -> 'banned_user_ids', '[]'::jsonb);
  IF p_banned THEN
    IF NOT (current_bans ? p_user_id::text) THEN
      current_bans := current_bans || jsonb_build_array(p_user_id::text);
    END IF;
  ELSE
    SELECT COALESCE(jsonb_agg(banned.value), '[]'::jsonb) INTO current_bans
    FROM jsonb_array_elements_text(current_bans) AS banned(value)
    WHERE banned.value <> p_user_id::text;
  END IF;

  UPDATE public.conversation_group_settings
  SET moderation_settings = jsonb_set(
    COALESCE(current_settings, '{}'::jsonb),
    '{banned_user_ids}', current_bans, true
  ),
  updated_at = now()
  WHERE conversation_id = p_conversation_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_group_member_restriction(
  p_conversation_id uuid,
  p_user_id uuid,
  p_until_ms bigint,
  p_reason text DEFAULT 'Temporary mute'::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  actor uuid := auth.uid();
  group_owner uuid;
  target_role text;
  current_settings jsonb;
  current_restrictions jsonb;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT c.created_by INTO group_owner
  FROM public.conversations c
  WHERE c.id = p_conversation_id AND c.is_group = true;

  IF group_owner IS NULL THEN RAISE EXCEPTION 'Group not found'; END IF;
  IF p_user_id = group_owner THEN RAISE EXCEPTION 'The group owner cannot be muted'; END IF;

  SELECT cm.role INTO target_role
  FROM public.conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_user_id;

  IF p_until_ms IS NOT NULL AND target_role IS NULL THEN
    RAISE EXCEPTION 'Target member is not in this group';
  END IF;

  IF target_role = 'admin' AND actor <> group_owner THEN
    RAISE EXCEPTION 'Only the group owner can mute an administrator';
  END IF;

  IF actor <> group_owner AND NOT (
    private.is_conversation_admin(p_conversation_id)
    AND EXISTS (
      SELECT 1 FROM public.conversation_group_settings gs
      WHERE gs.conversation_id = p_conversation_id
        AND COALESCE((gs.admin_permissions ->> 'manageMembers')::boolean, true)
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to manage members';
  END IF;

  IF p_until_ms IS NOT NULL
     AND p_until_ms <= (extract(epoch FROM now()) * 1000)::bigint THEN
    RAISE EXCEPTION 'Mute expiry must be in the future';
  END IF;

  INSERT INTO public.conversation_group_settings(conversation_id)
  VALUES (p_conversation_id)
  ON CONFLICT (conversation_id) DO NOTHING;

  SELECT gs.moderation_settings INTO current_settings
  FROM public.conversation_group_settings gs
  WHERE gs.conversation_id = p_conversation_id
  FOR UPDATE;

  current_restrictions := COALESCE(current_settings -> 'restrictions', '{}'::jsonb);
  IF p_until_ms IS NULL THEN
    current_restrictions := current_restrictions - p_user_id::text;
  ELSE
    current_restrictions := jsonb_set(
      current_restrictions,
      ARRAY[p_user_id::text],
      jsonb_build_object(
        'until', p_until_ms,
        'reason', left(COALESCE(p_reason, 'Temporary mute'), 200)
      ),
      true
    );
  END IF;

  UPDATE public.conversation_group_settings
  SET moderation_settings = jsonb_set(
    COALESCE(current_settings, '{}'::jsonb),
    '{restrictions}', current_restrictions, true
  ),
  updated_at = now()
  WHERE conversation_id = p_conversation_id;
END;
$function$;
