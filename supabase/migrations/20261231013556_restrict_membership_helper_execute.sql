-- The membership helper is used by authenticated RLS policies only.
-- Do not leave it executable by PUBLIC/anon.
revoke execute on function private.is_conversation_member(uuid) from public;
grant execute on function private.is_conversation_member(uuid) to authenticated;
