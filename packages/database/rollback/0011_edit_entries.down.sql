-- Rollback of 0011_edit_entries.sql. Edited values stay as they are.
drop function if exists public.update_event(uuid, text, boolean, date, timestamptz, timestamptz, text, text);
drop function if exists public.set_event_audience(uuid, text, boolean);
drop function if exists public.update_task(uuid, text, date);
drop function if exists app_private.check_event_edit(uuid);
drop function if exists public.use_ai_photo_quota();
