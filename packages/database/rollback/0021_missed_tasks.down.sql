-- Rollback of 0021_missed_tasks.sql.
drop function if exists public.srv_missed_tasks(date);
drop function if exists public.srv_claim_missed(date);
drop table if exists app_private.missed_runs;
