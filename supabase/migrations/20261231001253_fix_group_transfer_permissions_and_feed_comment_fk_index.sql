-- Applied to Supabase project vyrwvfdcmlabveqcwziy as migration 20261231001253.
-- Let the authenticated, RLS-checked ownership-transfer function update only
-- the owner column. Do not grant table-wide UPDATE on conversations.
GRANT UPDATE (created_by) ON TABLE public.conversations TO authenticated;

-- Cover the author_id foreign key for comment-author joins and profile deletion checks.
CREATE INDEX IF NOT EXISTS feed_post_comments_author_id_idx
  ON public.feed_post_comments (author_id);
