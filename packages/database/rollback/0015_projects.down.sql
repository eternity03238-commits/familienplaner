-- Rollback of 0015_projects.sql. Steps already created stay as ordinary tasks (link removed).
drop function if exists public.plan_project(uuid, jsonb);
drop index if exists public.tasks_parent_idx;
alter table public.tasks drop column if exists parent_task_id;
