-- 0018_tasks_kind_days.sql — Sprint 2 feedback: task types, done time, school-night repeats, tests, school refresh.
-- * tasks.kind: 'school' | 'routine' (null = decided by the app from source/subject). Guardians set it, per task or
--   for a whole series. Series tasks are routines unless said otherwise.
-- * tasks.done_at: when a task was ticked off (parents see "erledigt um 15:42").
-- * New repeat rules for tasks: 'schoolnights' (Sun–Thu, e.g. "Ranzen packen") and 'schooldays' (Mon–Fri);
--   set_series_days applies such a rule to an existing series (removes open occurrences on other weekdays).
-- * Learning plans name tests "Geografie-Test: …" (beste.schule "Sonstige Leistung" arrives as "Test …").
-- * request_school_refresh: child or parent asks for a fresh beste.schule import; the server tick picks it up.
-- Rollback: packages/database/rollback/0018_tasks_kind_days.down.sql

alter table public.tasks drop constraint tasks_recurrence_check;
alter table public.tasks add constraint tasks_recurrence_check check (recurrence in ('daily', 'weekly', 'biweekly', 'monthly', 'schoolnights', 'schooldays'));
alter table public.tasks add column kind text check (kind in ('school', 'routine'));
alter table public.tasks add column done_at timestamptz;
-- Children may tick off their own tasks: the done time changes with the status (0003 guard, extended).
create or replace function app_private.tasks_actor_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if auth.uid() is null then return new; end if;
  actor := app_private.current_person_id();
  if actor is not null and actor = old.child_person_id and (
       new.status = 'cancelled'
       or (to_jsonb(new) - 'status' - 'updated_at' - 'done_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'done_at')
     ) then
    raise exception 'Children may only mark their own tasks open or done' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.tasks_actor_guard() from public, anon, authenticated;

update public.tasks set done_at = updated_at where status = 'done' and done_at is null;
alter table public.integration_connections add column sync_requested_at timestamptz;

create or replace function public.set_task_done(p_task uuid, p_done boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or (t.child_person_id is distinct from me and not app_private.is_verified_guardian(t.child_person_id, me)
      and not app_private.can_access_child(t.child_person_id, 'tasks'::public.access_scope, 'write'::public.access_capability)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if t.status = 'cancelled' then raise exception 'Task is cancelled' using errcode = '22023'; end if;
  update public.tasks set status = case when p_done then 'done'::public.task_status else 'open'::public.task_status end,
    done_at = case when p_done then now() end, updated_at = now() where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_done then 'task.done' else 'task.reopened' end, 'task', p_task);
end;
$$;

create or replace function app_private.ensure_learning_plan(p_event uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare ev public.calendar_events; today date := (now() at time zone 'Europe/Berlin')::date; days integer;
  subj text; label text; steps text[]; offs integer[]; i integer; d date; n integer := 0;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not ev.all_day or ev.event_date is null then return 0; end if;
  if ev.plan_for is not distinct from ev.event_date then return 0; end if;            -- already planned for this date
  days := ev.event_date - today;                                                       -- study days: today … day before
  subj := coalesce(nullif(ev.subject, ''), 'Klassenarbeit');
  label := case when ev.title ilike 'Test%' then '-Test: ' else '-Arbeit: ' end;    -- beste.schule "Sonstige Leistung" = test
  if days <= 0 then steps := '{}';
  elsif days = 1 then steps := array['Wiederholen und Probetest']; offs := array[1];
  elsif days = 2 then steps := array['Stoff sammeln und üben', 'Probetest und Lücken schließen']; offs := array[2, 1];
  elsif days = 3 then steps := array['Stoff sammeln: Was kommt dran?', 'Üben', 'Probetest und Lücken schließen']; offs := array[3, 2, 1];
  else steps := array['Stoff sammeln: Was kommt dran?', 'Üben', 'Üben Teil 2', 'Probetest und Lücken schließen']; offs := array[least(5, days), 3, 2, 1];
  end if;
  -- Re-plan: open steps go, done steps stay (their work is done).
  delete from public.tasks where plan_event_id = ev.id and status <> 'done';
  for i in 1 .. coalesce(array_length(steps, 1), 0) loop
    d := ev.event_date - offs[i];
    if not exists (select 1 from public.tasks where plan_event_id = ev.id and title = app_private.clean_title(subj || label || steps[i])) then
      insert into public.tasks(child_person_id, title, due_on, provenance, subject, plan_event_id)
        values (ev.owner_person_id, app_private.clean_title(subj || label || steps[i]), d, 'learning_plan', subj, ev.id);
      n := n + 1;
    end if;
  end loop;
  update public.calendar_events set plan_for = ev.event_date where id = ev.id;
  return n;
end;
$$;
revoke all on function app_private.ensure_learning_plan(uuid) from public, anon, authenticated;

-- Which weekdays a repeat rule allows (ISO: 1 = Monday … 7 = Sunday).
create or replace function app_private.repeat_allows(p_rule text, p_day date) returns boolean
language sql immutable set search_path = '' as $$
  select case p_rule when 'schoolnights' then extract(isodow from p_day) in (7, 1, 2, 3, 4)
                     when 'schooldays' then extract(isodow from p_day) in (1, 2, 3, 4, 5) else true end;
$$;
revoke all on function app_private.repeat_allows(text, date) from public, anon, authenticated;

create or replace function public.add_task_series(p_child uuid, p_title text, p_first_due date, p_repeat text, p_until date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); series uuid := gen_random_uuid(); k integer := 0; n integer := 0; occ date;
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  perform app_private.check_repeat(case when p_repeat in ('schoolnights', 'schooldays') then 'daily' else p_repeat end, p_first_due, p_until);
  if p_first_due < current_date - 1 then raise exception 'Due date out of range' using errcode = '22023'; end if;
  loop
    occ := (p_first_due + app_private.repeat_step(case when p_repeat in ('schoolnights', 'schooldays') then 'daily' else p_repeat end, k))::date;
    exit when occ > p_until or k >= 400 or n >= 120;
    if app_private.repeat_allows(p_repeat, occ) then
      insert into public.tasks(child_person_id, title, due_on, provenance, series_id, recurrence, kind, created_by_person_id)
        values (p_child, app_private.clean_title(p_title), occ, 'manual', series, p_repeat, 'routine', me);
      n := n + 1;
    end if;
    k := k + 1;
  end loop;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.series_added', 'task_series', series);
  return series;
end;
$$;

-- Apply a weekday rule to an existing series: open occurrences on other days go; done ones stay.
create or replace function public.set_series_days(p_series uuid, p_rule text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); child uuid; n integer;
begin
  if p_rule not in ('daily', 'schoolnights', 'schooldays') then raise exception 'Unknown rule' using errcode = '22023'; end if;
  select child_person_id into child from public.tasks where series_id = p_series limit 1;
  if child is null or not app_private.is_verified_guardian(child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where series_id = p_series and status <> 'done' and due_on >= current_date
    and not app_private.repeat_allows(p_rule, due_on);
  get diagnostics n = row_count;
  update public.tasks set recurrence = p_rule, updated_at = now() where series_id = p_series and recurrence in ('daily', 'schoolnights', 'schooldays');
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id, metadata)
    values (me, 'task.series_days', 'task_series', p_series, jsonb_build_object('rule', p_rule, 'removed', n));
  return n;
end;
$$;

-- Mark a task (or its whole series) as school or routine. Guardians only.
create or replace function public.set_task_kind(p_task uuid, p_kind text, p_whole_series boolean default true) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks; n integer;
begin
  if p_kind not in ('school', 'routine') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  select * into t from public.tasks where id = p_task;
  if t.id is null or not app_private.is_verified_guardian(t.child_person_id, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.tasks set kind = p_kind, updated_at = now()
    where id = t.id or (p_whole_series and t.series_id is not null and series_id = t.series_id);
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Child (for itself) or guardian (for their children): fetch school data soon. At most every 15 minutes.
create or replace function public.request_school_refresh() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); n integer;
begin
  update public.integration_connections c set sync_requested_at = now()
    where c.provider = 'beste_schule' and c.revoked_at is null
      and (c.child_person_id = me or app_private.is_verified_guardian(c.child_person_id, me))
      and coalesce(c.last_synced_at, 'epoch') < now() - interval '15 minutes'
      and coalesce(c.sync_requested_at, 'epoch') < now() - interval '15 minutes';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Server tick: connections to import now (asked for, or older than 2 hours between 6 and 21 o'clock Berlin).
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

do $$ declare f text; begin
  foreach f in array array['public.set_series_days(uuid, text)', 'public.set_task_kind(uuid, text, boolean)', 'public.request_school_refresh()',
    'public.add_task_series(uuid, text, date, text, date)', 'public.set_task_done(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.srv_beste_due(integer) from public, anon, authenticated;
grant execute on function public.srv_beste_due(integer) to service_role;
