-- Rollback of 0029_child_events_from_diary.sql. Entries already added stay in the calendar.
drop function if exists public.add_event_by_child(text, date, text);
