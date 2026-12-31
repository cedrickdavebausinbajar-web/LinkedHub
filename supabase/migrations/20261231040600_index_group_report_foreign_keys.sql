create index if not exists group_reports_reporter_id_idx on public.group_reports (reporter_id);
create index if not exists group_reports_target_user_id_idx on public.group_reports (target_user_id);
create index if not exists group_reports_resolved_by_idx on public.group_reports (resolved_by);
