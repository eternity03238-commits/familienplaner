-- Rollback of 0018_tasks_kind_days.sql.
drop function if exists public.srv_beste_due(integer);
drop function if exists public.request_school_refresh();
drop function if exists public.set_task_kind(uuid, text, boolean);
drop function if exists public.set_series_days(uuid, text);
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
drop function if exists app_private.repeat_allows(text, date);
create or replace function app_private.ensure_learning_plan(p_event uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare ev public.calendar_events; today date := (now() at time zone 'Europe/Berlin')::date; days integer;
  subj text; steps text[]; offs integer[]; i integer; d date; n integer := 0;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not ev.all_day or ev.event_date is null then return 0; end if;
  if ev.plan_for is not distinct from ev.event_date then return 0; end if;            -- already planned for this date
  days := ev.event_date - today;                                                       -- study days: today … day before
  subj := coalesce(nullif(ev.subject, ''), 'Klassenarbeit');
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
    if not exists (select 1 from public.tasks where plan_event_id = ev.id and title = app_private.clean_title(subj || '-Arbeit: ' || steps[i])) then
      insert into public.tasks(child_person_id, title, due_on, provenance, subject, plan_event_id)
        values (ev.owner_person_id, app_private.clean_title(subj || '-Arbeit: ' || steps[i]), d, 'learning_plan', subj, ev.id);
      n := n + 1;
    end if;
  end loop;
  update public.calendar_events set plan_for = ev.event_date where id = ev.id;
  return n;
end;
$$;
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
  update public.tasks set status = case when p_done then 'done'::public.task_status else 'open'::public.task_status end, updated_at = now() where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_done then 'task.done' else 'task.reopened' end, 'task', p_task);
end;
$$;
create or replace function app_private.tasks_actor_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if auth.uid() is null then return new; end if;
  actor := app_private.current_person_id();
  if actor is not null and actor = old.child_person_id and (
       new.status = 'cancelled'
       or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at')
     ) then
    raise exception 'Children may only mark their own tasks open or done' using errcode = '42501';
  end if;
  return new;
end;
$$;
alter table public.integration_connections drop column if exists sync_requested_at;
alter table public.tasks drop column if exists done_at;
alter table public.tasks drop column if exists kind;
update public.tasks set recurrence = 'daily' where recurrence in ('schoolnights', 'schooldays');
alter table public.tasks drop constraint tasks_recurrence_check;
alter table public.tasks add constraint tasks_recurrence_check check (recurrence in ('daily', 'weekly', 'biweekly', 'monthly'));
