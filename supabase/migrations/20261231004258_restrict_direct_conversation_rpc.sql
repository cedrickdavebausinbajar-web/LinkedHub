-- Keep the direct-conversation RPC available to signed-in users only.
-- SECURITY DEFINER is required for atomic creation of both membership rows.
-- The RPC validates the caller and target account internally.
REVOKE EXECUTE ON FUNCTION public.open_direct_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_direct_conversation(uuid) TO authenticated;
