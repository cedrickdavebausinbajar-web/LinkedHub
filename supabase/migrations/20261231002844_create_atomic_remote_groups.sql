create or replace function public.create_group_conversation(p_title text, p_member_ids uuid[] default '{}'::uuid[])
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_user_id uuid := auth.uid();
  v_conversation_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if length(btrim(coalesce(p_title, ''))) < 1 or length(btrim(p_title)) > 48 then
    raise exception 'Group name must contain 1 to 48 characters' using errcode = '22023';
  end if;
  insert into public.conversations (title, is_group, created_by)
  values (btrim(p_title), true, v_user_id)
  returning id into v_conversation_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation_id, v_user_id, 'admin');

  insert into public.conversation_members (conversation_id, user_id, role)
  select v_conversation_id, member_id, 'member'
  from (
    select distinct unnest(coalesce(p_member_ids, '{}'::uuid[])) as member_id
  ) selected
  where member_id is not null and member_id <> v_user_id
    and exists (select 1 from public.profiles p where p.id = member_id);

  return v_conversation_id;
end;
$function$;

revoke all on function public.create_group_conversation(text, uuid[]) from public, anon;
grant execute on function public.create_group_conversation(text, uuid[]) to authenticated;
