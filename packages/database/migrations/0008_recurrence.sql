-- 0008_recurrence.sql — Repeating events and tasks (daily, weekly, every two weeks, monthly).
-- Series are materialised as single rows sharing a series_id: simple to read, filter and secure with the
-- existing RLS; nothing has to expand rules at read time. Limits: up to 12 months, at most 120 occurrences.
-- Timed events keep their Berlin wall-clock time across daylight saving changes (rule 8).
-- Rollback: packages/database/rollback/0008_recurrence.down.sql

alter table public.calendar_events add column series_id uuid, add column recurrence text
  check (recurrence is null or recurrence in ('daily', 'weekly', 'biweekly', 'monthly'));
alter table public.tasks add column series_id uuid, add column recurrence text
  check (recurrence is null or recurrence in ('daily', 'weekly', 'biweekly', 'monthly'));
create index calendar_events_series_idx on public.calendar_events(series_id) where series_id is not null;
create index tasks_series_idx on public.tasks(series_id) where series_id is not null;

-- k-th occurrence offset for a repeat rule.
create or replace function app_private.repeat_step(p_repeat text, k integer) returns interval
language sql immutable set search_path = '' as $$
  select case p_repeat when 'daily' then make_interval(days => k) when 'weekly' then make_interval(days => 7 * k)
    when 'biweekly' then make_interval(days => 14 * k) when 'monthly' then make_interval(months => k) end;
$$;
revoke all on function app_private.repeat_step(text, integer) from public, anon, authenticated;

create or replace function app_private.check_repeat(p_repeat text, p_first date, p_until date) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_repeat not in ('daily', 'weekly', 'biweekly', 'monthly') then raise exception 'Unknown repeat rule' using errcode = '22023'; end if;
  if p_first is null or p_until is null or p_until < p_first or p_until > p_first + 366 then
    raise exception 'Repeat end must be within 12 months after the first date' using errcode = '22023';
  end if;
end;
$$;
revoke all on function app_private.check_repeat(text, date, date) from public, anon, authenticated;

create or replace function public.add_event_series(
  p_owner uuid, p_title text, p_all_day boolean, p_date date, p_starts_at timestamptz, p_ends_at timestamptz,
  p_location text, p_for_family boolean, p_repeat text, p_until date
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app_private.require_person(); series uuid := gen_random_uuid(); k integer := 0; n integer := 0;
  first_day date := case when p_all_day then p_date else (p_starts_at at time zone 'Europe/Berlin')::date end;
  local_start timestamp := p_starts_at at time zone 'Europe/Berlin'; dur interval := p_ends_at - p_starts_at;
  occ date; vis text;
begin
  -- Same rules as add_event (0006): own calendar or own child, no child devices, valid times, short location.
  if p_owner is distinct from me and not app_private.is_verified_guardian(p_owner, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.child_devices d where d.auth_user_id = auth.uid()) then raise exception 'Children cannot add events yet' using errcode = '42501'; end if;
  if p_all_day then
    if p_date is null or p_starts_at is not null or p_ends_at is not null then raise exception 'All-day events need only a date' using errcode = '22023'; end if;
  elsif p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at - p_starts_at > interval '1 day' then
    raise exception 'Invalid time range' using errcode = '22023';
  end if;
  if char_length(coalesce(p_location, '')) > 200 then raise exception 'Location too long' using errcode = '22023'; end if;
  perform app_private.clean_title(p_title);
  perform app_private.check_repeat(p_repeat, first_day, p_until);
  vis := case when p_owner = me and p_for_family then 'family' else 'private' end;
  loop
    occ := (first_day + app_private.repeat_step(p_repeat, k))::date;
    exit when occ > p_until or n >= 120;
    insert into public.calendar_events(owner_person_id, title, location, all_day, event_date, starts_at, ends_at, visibility, source, series_id, recurrence)
      values (p_owner, app_private.clean_title(p_title), nullif(btrim(coalesce(p_location, '')), ''), p_all_day,
              case when p_all_day then occ end,
              case when p_all_day then null else (local_start + app_private.repeat_step(p_repeat, k)) at time zone 'Europe/Berlin' end,
              case when p_all_day then null else ((local_start + app_private.repeat_step(p_repeat, k)) at time zone 'Europe/Berlin') + dur end,
              vis, 'manual', series, p_repeat);
    k := k + 1; n := n + 1;
  end loop;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.series_added', 'calendar_event_series', series);
  return series;
end;
$$;

create or replace function public.add_task_series(p_child uuid, p_title text, p_first_due date, p_repeat text, p_until date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); series uuid := gen_random_uuid(); k integer := 0; occ date;
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  perform app_private.check_repeat(p_repeat, p_first_due, p_until);
  if p_first_due < current_date - 1 then raise exception 'Due date out of range' using errcode = '22023'; end if;
  loop
    occ := (p_first_due + app_private.repeat_step(p_repeat, k))::date;
    exit when occ > p_until or k >= 120;
    insert into public.tasks(child_person_id, title, due_on, provenance, series_id, recurrence)
      values (p_child, app_private.clean_title(p_title), occ, 'manual', series, p_repeat);
    k := k + 1;
  end loop;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.series_added', 'task_series', series);
  return series;
end;
$$;

-- Deletes the series from today on (past occurrences stay as a record). Same rights as single deletes.
create or replace function public.delete_event_series(p_series uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); owner uuid; n integer;
begin
  select owner_person_id into owner from public.calendar_events where series_id = p_series and source = 'manual' limit 1;
  if owner is null or (owner is distinct from me and not app_private.is_verified_guardian(owner, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  delete from public.calendar_events where series_id = p_series and source = 'manual'
    and coalesce(event_date, (starts_at at time zone 'Europe/Berlin')::date) >= (now() at time zone 'Europe/Berlin')::date;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.series_deleted', 'calendar_event_series', p_series);
  return n;
end;
$$;

create or replace function public.delete_task_series(p_series uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); child uuid; n integer;
begin
  select child_person_id into child from public.tasks where series_id = p_series limit 1;
  if child is null or not app_private.is_verified_guardian(child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where series_id = p_series and status <> 'done' and coalesce(due_on, current_date) >= current_date;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.series_deleted', 'task_series', p_series);
  return n;
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'public.add_event_series(uuid, text, boolean, date, timestamptz, timestamptz, text, boolean, text, date)',
    'public.add_task_series(uuid, text, date, text, date)', 'public.delete_event_series(uuid)', 'public.delete_task_series(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
