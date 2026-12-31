-- Raise Supabase Storage per-object limits for real media uploads.
-- Feed/video and chat attachments: 100 MiB each.
-- Profile pictures and banners: 25 MiB each.
UPDATE storage.buckets
SET file_size_limit = CASE id
  WHEN 'feed-media' THEN 104857600
  WHEN 'chat-attachments' THEN 104857600
  WHEN 'profile-media' THEN 26214400
  ELSE file_size_limit
END
WHERE id IN ('feed-media', 'chat-attachments', 'profile-media');
