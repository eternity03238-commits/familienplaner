-- 0012_push.sql — Reminders on the phone (Web Push, ADR-0010).
-- * push_subscriptions: one row per device that switched reminders on (only the owner reads its own rows).
-- * A child's request to a parent notifies that parent once (request_notice), checked against the caller.
-- * Evening overview for tomorrow (srv_daily_digest) mirrors the read rules of calendar_owner_read / tasks:
--   a person only ever gets lines it could read in the app. Runs at most once per day (app_private.push_digest_runs).
-- * Child device tickets become short, typeable codes (see bottom).
-- Rollback: packages/database/rollback/0012_push.down.sql

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0
);
create index push_subscriptions_person_idx on public.push_subscriptions(person_id);
alter table public.push_subscriptions enable row level security;
alter table public.push_subscriptions force row level security;
revoke all on table public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
create policy push_subscriptions_own_read on public.push_subscriptions for select to authenticated
  using (person_id = app_private.current_person_id());

alter table public.tasks add column notified_at timestamptz;
create table app_private.push_digest_runs (day date primary key, ran_at timestamptz not null default now());
revoke all on table app_private.push_digest_runs from public, anon, authenticated;

-- Device switches reminders on (or moves to another person, e.g. after re-pairing). Max 10 devices per person.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  insert into public.push_subscriptions(person_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set person_id = me, p256dh = excluded.p256dh, auth = excluded.auth, failures = 0;
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where person_id = me order by created_at desc offset 10);
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'push.subscribed', 'person', me);
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and person_id = me;
end;
$$;

-- "Test senden": returns the caller (max 10 per day), so the server sends only to the caller's own devices.
create or replace function public.push_self_test() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  if (select count(*) from public.audit_events where actor_person_id = me and action = 'push.test' and occurred_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many test messages today' using errcode = '54000';
  end if;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'push.test', 'person', me);
  return me;
end;
$$;

-- Called by the child's app right after sending a request: tells the server whom to notify, once.
create or replace function public.request_notice(p_task uuid)
returns table(target uuid, from_name text, title text, due_on date)
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or t.created_by_person_id is distinct from me or t.provenance <> 'child' or t.child_person_id = me
     or t.notified_at is not null or t.created_at < now() - interval '10 minutes' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.tasks set notified_at = now() where id = t.id;
  return query select t.child_person_id, p.display_name, t.title, t.due_on from public.persons p where p.id = me;
end;
$$;

-- Server only: devices of one person, and the result of a send (gone → delete, else count failures).
create or replace function public.srv_push_targets(p_person uuid) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth from public.push_subscriptions s where s.person_id = p_person and s.failures < 20;
$$;

create or replace function public.srv_push_result(p_endpoint text, p_ok boolean, p_gone boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_gone then delete from public.push_subscriptions where endpoint = p_endpoint; return; end if;
  update public.push_subscriptions set last_success_at = case when p_ok then now() else last_success_at end,
    failures = case when p_ok then 0 else failures + 1 end where endpoint = p_endpoint;
end;
$$;

-- Server only: claims the evening run for a day (idempotent: second call returns false).
create or replace function public.srv_claim_digest(p_day date) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into app_private.push_digest_runs(day) values (p_day) on conflict do nothing;
  return found;
end;
$$;

-- Server only: tomorrow's lines per person with at least one device. Same visibility as in the app.
create or replace function public.srv_daily_digest(p_day date)
returns table(person_id uuid, kind text, line text, sort_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with people as (select distinct s.person_id from public.push_subscriptions s),
  ev as (
    select e.* from public.calendar_events e
    where coalesce(e.event_date, (e.starts_at at time zone 'Europe/Berlin')::date) = p_day
  )
  -- events
  select pp.person_id, 'event', case when ev.all_day then ev.title
           else to_char(ev.starts_at at time zone 'Europe/Berlin', 'HH24:MI') || ' ' || ev.title end,
         coalesce(ev.starts_at, p_day::timestamptz)
  from people pp join ev on (
       ev.owner_person_id = pp.person_id
    or app_private.is_verified_guardian(ev.owner_person_id, pp.person_id)
    or (ev.visibility = 'family' and exists (select 1 from public.family_memberships a join public.family_memberships b on b.family_id = a.family_id
                                             where a.person_id = pp.person_id and b.person_id = ev.owner_person_id))
    or (ev.visibility = 'adults' and exists (select 1 from public.family_memberships a join public.family_memberships b on b.family_id = a.family_id
                                             where a.person_id = pp.person_id and a.role in ('adult', 'guardian') and b.person_id = ev.owner_person_id)))
  union all
  -- own open tasks (missions; requests to a parent)
  select pp.person_id, 'task', t.title, p_day::timestamptz
  from people pp join public.tasks t on t.child_person_id = pp.person_id and t.due_on = p_day and t.status = 'open'
  union all
  -- guardians: their children's open tasks for tomorrow
  select pp.person_id, 'child_task', c.display_name || ': ' || t.title, p_day::timestamptz
  from people pp join public.tasks t on t.due_on = p_day and t.status = 'open' and app_private.is_verified_guardian(t.child_person_id, pp.person_id)
  join public.persons c on c.id = t.child_person_id
$$;

do $$ declare f text; begin
  foreach f in array array['public.save_push_subscription(text, text, text)', 'public.delete_push_subscription(text)',
                           'public.push_self_test()', 'public.request_notice(uuid)'] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.srv_push_targets(uuid)', 'public.srv_push_result(text, boolean, boolean)',
                           'public.srv_claim_digest(date)', 'public.srv_daily_digest(date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;


-- Child device tickets become short and typeable ("K7P4-M2QX", 32^8 ≈ 10^12, 10 minutes, single use), so a child can
-- also connect inside the home-screen app, which iPhone keeps separate from Safari (a scanned QR always opens Safari).
create or replace function app_private.new_pairing_code() returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea := extensions.gen_random_bytes(8); s text := ''; i integer;
begin
  for i in 0..7 loop
    s := s || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
    if i = 3 then s := s || '-'; end if;
  end loop;
  return s;
end;
$$;
revoke all on function app_private.new_pairing_code() from public, anon, authenticated;

create or replace function public.create_child_pairing_code(p_child uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); secret text := app_private.new_pairing_code();
begin
  if not app_private.is_verified_guardian(p_child, me) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  -- Only the newest code of a child is valid.
  update public.child_pairing_codes set expires_at = now()
    where child_person_id = p_child and used_at is null and expires_at > now();
  insert into public.child_pairing_codes(child_person_id, code_hash, created_by, expires_at)
    values (p_child, app_private.sha256(secret), me, now() + interval '10 minutes');
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, 'child_device.code_created', 'person', p_child);
  return secret;
end;
$$;
revoke all on function public.create_child_pairing_code(uuid) from public, anon, service_role;
grant execute on function public.create_child_pairing_code(uuid) to authenticated;
