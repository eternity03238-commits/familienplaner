-- Rollback of 0016_person_look.sql.
drop function if exists public.set_person_look(uuid, text, text);
alter table public.persons drop column if exists world;
alter table public.persons drop column if exists look;
