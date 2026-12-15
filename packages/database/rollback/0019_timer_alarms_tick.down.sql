-- Rollback of 0019_timer_alarms_tick.sql. Extensions stay installed (harmless); the job and token go.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'familyos-tick';
  end if;
  delete from vault.secrets where name = 'familyos_tick_token';
end $$;
drop function if exists public.srv_tick_ok(text);
drop function if exists public.srv_claim_timer_alarms();
drop function if exists public.cancel_timer_alarm();
drop function if exists public.set_timer_alarm(uuid, text, integer);
drop table if exists app_private.settings;
drop table if exists public.timer_alarms;
