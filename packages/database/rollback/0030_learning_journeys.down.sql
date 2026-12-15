-- Rollback of 0030_learning_journeys.sql. Removes the server copy of learning journeys (the child's browser copy stays).
drop function if exists public.learning_overview();
drop function if exists public.my_learning_journeys();
drop function if exists public.save_learning_journey(uuid, text, text, integer, integer, integer, integer, integer, boolean, integer, text, text, timestamptz);
drop table if exists public.learning_reflections;
drop table if exists public.learning_journeys;
