-- Rollback of 0020_mood_checkins.sql (removes all mood entries).
drop function if exists public.family_moods(uuid, integer);
drop function if exists public.save_mood(integer, text, text, text, boolean);
drop table if exists public.mood_checkins;
