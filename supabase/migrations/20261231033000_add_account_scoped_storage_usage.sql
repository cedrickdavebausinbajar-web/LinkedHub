create or replace function public.get_my_storage_usage()
returns table (bucket_id text, object_count bigint, bytes_used bigint)
language sql
stable
security definer
set search_path = pg_catalog, storage
as $$
  select o.bucket_id,
         count(*)::bigint as object_count,
         coalesce(sum(case
           when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint
           else 0
         end), 0)::bigint as bytes_used
  from storage.objects o
  where auth.uid() is not null
    and (o.owner = auth.uid() or o.owner_id = auth.uid()::text)
    and o.bucket_id in ('profile-media','feed-media','chat-attachments')
    and o.archived_at is null
    and coalesce(o.is_delete_marker,false) = false
  group by o.bucket_id
  order by o.bucket_id;
$$;
revoke all on function public.get_my_storage_usage() from public, anon;
grant execute on function public.get_my_storage_usage() to authenticated;
