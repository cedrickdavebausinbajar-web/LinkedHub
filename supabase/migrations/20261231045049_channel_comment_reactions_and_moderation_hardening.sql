-- Persist channel comment reactions and prevent authors from changing moderation-owned fields.
create table if not exists public.channel_comment_reactions (
  comment_id uuid not null references public.channel_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍','❤️','😂','😮')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);
create index if not exists channel_comment_reactions_user_id_idx
  on public.channel_comment_reactions(user_id);
alter table public.channel_comment_reactions enable row level security;
drop policy if exists channel_comment_reactions_read on public.channel_comment_reactions;
create policy channel_comment_reactions_read
  on public.channel_comment_reactions for select to authenticated using (true);
drop policy if exists channel_comment_reactions_insert on public.channel_comment_reactions;
create policy channel_comment_reactions_insert
  on public.channel_comment_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.channel_comments c
      join public.channel_posts p on p.id = c.post_id
      join public.channel_members m on m.channel_id = p.channel_id
      where c.id = channel_comment_reactions.comment_id
        and m.user_id = (select auth.uid())
    )
  );
drop policy if exists channel_comment_reactions_delete on public.channel_comment_reactions;
create policy channel_comment_reactions_delete
  on public.channel_comment_reactions for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.channel_comment_reactions to authenticated;

create or replace function private.guard_channel_comment_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public, private
as $$
declare
  v_channel_id uuid;
begin
  if tg_op = 'INSERT' then
    if new.parent_id is not null and not exists (
      select 1 from public.channel_comments parent
      where parent.id = new.parent_id and parent.post_id = new.post_id
    ) then
      raise exception 'Reply parent must belong to the same channel post';
    end if;
    return new;
  end if;

  if new.post_id is distinct from old.post_id
     or new.author_id is distinct from old.author_id
     or new.parent_id is distinct from old.parent_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Comment ownership and thread placement cannot be changed';
  end if;

  select p.channel_id into v_channel_id
  from public.channel_posts p where p.id = old.post_id;

  if new.pinned_at is distinct from old.pinned_at
     and not private.is_channel_admin(v_channel_id) then
    raise exception 'Only channel owners and admins can pin comments';
  end if;

  return new;
end;
$$;
revoke all on function private.guard_channel_comment_mutation() from public, anon, authenticated;
drop trigger if exists channel_comments_guard_mutation on public.channel_comments;
create trigger channel_comments_guard_mutation
before insert or update on public.channel_comments
for each row execute function private.guard_channel_comment_mutation();

do $$
begin
  alter publication supabase_realtime add table public.channel_comment_reactions;
exception when duplicate_object then null;
end $$;
