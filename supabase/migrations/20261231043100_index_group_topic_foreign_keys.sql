create index if not exists group_topics_created_by_idx on public.group_topics(created_by);
create index if not exists group_topic_messages_sender_id_idx on public.group_topic_messages(sender_id);