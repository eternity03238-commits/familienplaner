-- Rollback of 0025_exam_topic_from_photo.sql. Topics already added stay on the events.
drop function if exists public.add_exam_topic(uuid, text);
