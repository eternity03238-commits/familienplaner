-- 0019_timer_alarms_tick.sql — Timer alarm from the server, and a one-minute server tick (Sprint 2).
-- * timer_alarms: one running focus timer per person (child). The device stores when it ends; the server sends a
--   push notification at that moment, so the alarm also arrives when the app is in the background or closed.
-- * Tick: pg_cron calls the app every minute (pg_net). The app then sends due timer alarms, imports beste.schule
--   when due (0018) and sends the evening overview once a day. The call carries a random token that exists only in
--   Supabase Vault (created here, never in git); the app checks it with srv_tick_ok. Where pg_cron/pg_net are not
--   available (local tests) only tables and functions are created.
-- Rollback: packages/database/rollback/0019_timer_alarms_tick.down.sql

create table public.timer_alarms (
  person_id uuid primary key references public.persons(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  fires_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.timer_alarms enable row level security;
alter table public.timer_alarms force row level security;
create policy timer_alarms_own_read on public.timer_alarms for select to authenticated using (person_id = app_private.current_person_id());
revoke all on public.timer_alarms from public, anon, authenticated;
grant select on public.timer_alarms to authenticated;

create table app_private.settings (key text primary key, value text not null);
revoke all on app_private.settings from public, anon, authenticated;
-- The app address the tick calls (preview, where the family uses the app). Change with an UPDATE when going live.
insert into app_private.settings(key, value) values
  ('tick_url', 'https://familienplaner-git-sprint1-familie-onboarding-katschi.vercel.app/api/cron/tick');

-- Start, extend or resume: the alarm rings p_seconds from now (1 s … 2 h). One timer per person.
create or replace function public.set_timer_alarm(p_task uuid, p_title text, p_seconds integer) returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t uuid; at timestamptz;
begin
  if p_seconds is null or p_seconds < 1 or p_seconds > 7200 then raise exception 'Timer out of range' using errcode = '22023'; end if;
  select id into t from public.tasks where id = p_task and (child_person_id = me or app_private.is_verified_guardian(child_person_id, me));
  at := now() + make_interval(secs => p_seconds);
  insert into public.timer_alarms(person_id, task_id, title, fires_at, sent_at)
    values (me, t, app_private.clean_title(left(coalesce(nullif(p_title, ''), 'Timer'), 200)), at, null)
    on conflict (person_id) do update set task_id = excluded.task_id, title = excluded.title, fires_at = excluded.fires_at, sent_at = null, created_at = now();
  return at;
end;
$$;

create or replace function public.cancel_timer_alarm() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.timer_alarms where person_id = app_private.require_person();
$$;

-- Server: due alarms, each handed out once.
create or replace function public.srv_claim_timer_alarms()
returns table (person_id uuid, task_id uuid, title text)
language sql volatile security definer set search_path = '' as $$
  update public.timer_alarms a set sent_at = now()
  where a.sent_at is null and a.fires_at <= now() + interval '5 seconds'
  returning a.person_id, a.task_id, a.title;
$$;

-- Server: is this the tick token from Vault?
create or replace function public.srv_tick_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_token is not null and length(p_token) >= 32 and exists (
    select 1 from vault.decrypted_secrets s where s.name = 'familyos_tick_token' and s.decrypted_secret = p_token);
$$;

revoke all on function public.set_timer_alarm(uuid, text, integer) from public, anon, service_role;
grant execute on function public.set_timer_alarm(uuid, text, integer) to authenticated;
revoke all on function public.cancel_timer_alarm() from public, anon, service_role;
grant execute on function public.cancel_timer_alarm() to authenticated;
revoke all on function public.srv_claim_timer_alarms() from public, anon, authenticated;
grant execute on function public.srv_claim_timer_alarms() to service_role;
revoke all on function public.srv_tick_ok(text) from public, anon, authenticated;
grant execute on function public.srv_tick_ok(text) to service_role;

-- Token (random, only in Vault) and the one-minute job, where the platform offers them.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'familyos_tick_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'familyos_tick_token', 'familyOS server tick (0019)');
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'familyos-tick';
    perform cron.schedule('familyos-tick', '* * * * *', $job$
      select net.http_post(
        url := (select value from app_private.settings where key = 'tick_url'),
        headers := jsonb_build_object('content-type', 'application/json',
          'x-familyos-tick', (select decrypted_secret from vault.decrypted_secrets where name = 'familyos_tick_token')),
        body := '{}'::jsonb, timeout_milliseconds := 30000)
    $job$);
  else
    raise notice 'pg_cron/pg_net not available: tick not scheduled (expected in local tests)';
  end if;
end $$;
