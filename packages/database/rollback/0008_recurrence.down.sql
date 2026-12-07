-- Rollback of 0008_recurrence.sql. Occurrences already created stay as single events/tasks.
drop function if exists public.add_event_series(uuid, text, boolean, date, timestamptz, timestamptz, text, boolean, text, date);
drop function if exists public.add_task_series(uuid, text, date, text, date);
drop function if exists public.delete_event_series(uuid);
drop function if exists public.delete_task_series(uuid);
drop function if exists app_private.check_repeat(text, date, date);
drop function if exists app_private.repeat_step(text, integer);
drop index if exists public.calendar_events_series_idx;
drop index if exists public.tasks_series_idx;
alter table public.calendar_events drop column if exists recurrence, drop column if exists series_id;
alter table public.tasks drop column if exists recurrence, drop column if exists series_id;
