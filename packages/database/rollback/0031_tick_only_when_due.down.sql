-- Rollback of 0031_tick_only_when_due.sql: the job calls the app every minute again, srv_beste_due as in 0018.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'familyos-tick';
    perform cron.schedule('familyos-tick', '* * * * *', $job$
      select net.http_post(
        url := (select value from app_private.settings where key = 'tick_url'),
        headers := jsonb_build_object('content-type', 'application/json',
          'x-familyos-tick', (select decrypted_secret from vault.decrypted_secrets where name = 'familyos_tick_token')),
        body := '{}'::jsonb, timeout_milliseconds := 30000)
    $job$);
  end if;
end $$;
create or replace function public.srv_beste_due(p_limit integer default 3)
returns table (connection_id uuid, owner_person_id uuid, child_person_id uuid, child_name text, account text, tokens jsonb, last_synced_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.* from public.srv_beste_connections(null) b
  join public.integration_connections c on c.id = b.connection_id
  where (c.sync_requested_at is not null and c.sync_requested_at > coalesce(c.last_synced_at, 'epoch'))
     or (coalesce(c.last_synced_at, 'epoch') < now() - interval '2 hours'
         and extract(hour from now() at time zone 'Europe/Berlin') between 6 and 21)
  order by c.sync_requested_at desc nulls last, c.last_synced_at nulls first
  limit greatest(1, least(p_limit, 10));
$$;
revoke all on function public.srv_beste_due(integer) from public, anon, authenticated;
grant execute on function public.srv_beste_due(integer) to service_role;
drop function if exists app_private.tick_has_work(timestamptz);
drop function if exists app_private.beste_due(public.integration_connections);
