-- 0031_tick_only_when_due.sql — Rechenzeit sparen (15.12.2026).
-- Bisher rief pg_cron die App jede Minute auf (0019), rund um die Uhr: ~1.440 Server-Aufrufe am Tag, fast alle ohne
-- Arbeit. Jetzt prüft die Datenbank zuerst billig, ob es etwas zu tun gibt, und ruft die App nur dann auf:
--   * ein Timer-Alarm ist fällig,
--   * beste.schule ist fällig (wie srv_beste_due, ohne Tokens zu entschlüsseln),
--   * 17:30–17:40 Berlin und die Abendübersicht für morgen lief noch nicht,
--   * 20:30–20:40 Berlin und „Was heute offen blieb“ lief noch nicht.
-- Außerdem: Eine beste.schule-Verbindung, deren Abgleich fehlschlug, wurde tagsüber jede Minute neu versucht (ein
-- Fehlschlag setzt last_synced_at nicht). Jetzt: höchstens alle 30 Minuten nach einem Fehler, und gar nicht mehr,
-- wenn eine neue Anmeldung nötig ist (reauth_required) – das zeigt die App den Eltern an.
-- Rollback: packages/database/rollback/0031_tick_only_when_due.down.sql

-- Same rule for "due" in one place; cheap (no Vault), used by srv_beste_due and by the tick gate.
create or replace function app_private.beste_due(c public.integration_connections) returns boolean
language sql stable security definer set search_path = '' as $$
  select c.provider = 'beste_schule' and c.revoked_at is null and c.status <> 'reauth_required'
    and ((c.sync_requested_at is not null and c.sync_requested_at > coalesce(c.last_synced_at, 'epoch'))
         or (coalesce(c.last_synced_at, 'epoch') < now() - interval '2 hours'
             and extract(hour from now() at time zone 'Europe/Berlin') between 6 and 21))
    and not exists (select 1 from public.sync_runs r where r.connection_id = c.id and r.outcome = 'error'
                    and coalesce(r.ended_at, r.started_at) > now() - interval '30 minutes');
$$;
revoke all on function app_private.beste_due(public.integration_connections) from public, anon, authenticated, service_role;

create or replace function public.srv_beste_due(p_limit integer default 3)
returns table (connection_id uuid, owner_person_id uuid, child_person_id uuid, child_name text, account text, tokens jsonb, last_synced_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.* from public.srv_beste_connections(null) b
  join public.integration_connections c on c.id = b.connection_id
  where app_private.beste_due(c)
  order by c.sync_requested_at desc nulls last, c.last_synced_at nulls first
  limit greatest(1, least(p_limit, 10));
$$;
revoke all on function public.srv_beste_due(integer) from public, anon, authenticated;
grant execute on function public.srv_beste_due(integer) to service_role;

-- The gate pg_cron asks every minute before it calls the app. Only reads; no tokens, no personal data.
create or replace function app_private.tick_has_work(p_at timestamptz default now()) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare berlin timestamp := p_at at time zone 'Europe/Berlin'; hm text := to_char(p_at at time zone 'Europe/Berlin', 'HH24:MI');
begin
  if exists (select 1 from public.timer_alarms a where a.sent_at is null and a.fires_at <= p_at + interval '5 seconds') then return true; end if;
  if exists (select 1 from public.integration_connections c where c.provider = 'beste_schule' and app_private.beste_due(c)) then return true; end if;
  if hm >= '17:30' and hm < '17:40' and not exists (select 1 from app_private.push_digest_runs d where d.day = berlin::date + 1) then return true; end if;
  if hm >= '20:30' and hm < '20:40' and not exists (select 1 from app_private.missed_runs m where m.day = berlin::date) then return true; end if;
  return false;
end;
$$;
revoke all on function app_private.tick_has_work(timestamptz) from public, anon, authenticated, service_role;

-- Same job name and schedule; the HTTP call only happens when the gate says so.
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
      where app_private.tick_has_work()
    $job$);
  else
    raise notice 'pg_cron/pg_net not available: tick gate created, job not scheduled (expected in local tests)';
  end if;
end $$;
