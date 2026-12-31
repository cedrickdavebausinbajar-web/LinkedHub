-- Keep the atomic direct-message RPC's SECURITY DEFINER execution on a trusted search path.
-- All application tables and auth helpers are schema-qualified in the function body.
alter function public.open_direct_conversation(uuid)
  set search_path = pg_catalog, public, pg_temp;
