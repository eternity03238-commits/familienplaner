-- 0014_learning_plans.sql — Study plan for every class test, and cleaner school imports (ADR-0011, ADR-0012).
-- * Every exam event gets up to four short study steps as tasks for the child (provenance 'learning_plan',
--   linked via tasks.plan_event_id): "Stoff sammeln", "Üben", "Üben Teil 2", "Probetest", spread over the days
--   before the test and compressed when it is close. Re-planned only when the test date changes; done steps stay.
-- * beste.schule: the same homework/exam appearing in two lessons (double periods) maps onto one entry.
-- Rollback: packages/database/rollback/0014_learning_plans.down.sql

alter table public.tasks add column plan_event_id uuid references public.calendar_events(id) on delete cascade;
create index tasks_plan_event_idx on public.tasks(plan_event_id) where plan_event_id is not null;
alter table public.calendar_events add column plan_for date;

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
revoke all on function app_private.ensure_learning_plan(uuid) from public, anon, authenticated;

-- Parents (or the child itself) ask for a study plan for any all-day test they entered themselves.
create or replace function public.create_learning_plan(p_event uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events; n integer;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not (ev.owner_person_id = me or app_private.is_verified_guardian(ev.owner_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if not ev.all_day then raise exception 'Only for all-day tests' using errcode = '22023'; end if;
  update public.calendar_events set plan_for = null where id = ev.id;
  n := app_private.ensure_learning_plan(ev.id);
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'learning_plan.created', 'calendar_event', ev.id);
  return n;
end;
$$;
revoke all on function public.create_learning_plan(uuid) from public, anon, service_role;
grant execute on function public.create_learning_plan(uuid) to authenticated;

-- Applies one import window. p_items: [{external_id, kind: 'homework'|'exam', version, title, subject, date}]
-- homework → task for the child (due_on = date), exam → all-day family event. Items that vanished from the window
-- are removed unless the child already ticked them off. Returns the number of items applied.
create or replace function public.srv_apply_beste_items(p_connection uuid, p_from date, p_to date, p_items jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; e jsonb; mapped uuid; n integer := 0; seen text[] := '{}'; kind text;
begin
  select * into con from public.integration_connections where id = p_connection and provider = 'beste_schule' and revoked_at is null for update;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'invalid items' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    kind := e->>'kind';
    if kind not in ('homework', 'exam') or (e->>'date') is null then continue; end if;
    seen := seen || (e->>'external_id');
    select internal_id into mapped from public.external_resource_mappings
      where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
    if kind = 'homework' then
      -- Same homework entered in two lessons (double periods): attach the second id to the existing task.
      if mapped is null then
        select t.id into mapped from public.tasks t where t.child_person_id = con.child_person_id and t.provenance = 'beste_schule'
          and t.title = app_private.clean_title(left(e->>'title', 200)) and t.due_on = (e->>'date')::date limit 1;
        if mapped is not null then
          insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
            values (con.id, kind, e->>'external_id', mapped, e->>'version') on conflict do nothing;
        end if;
      end if;
      if mapped is null then
        insert into public.tasks(child_person_id, title, due_on, provenance, subject)
          values (con.child_person_id, app_private.clean_title(left(e->>'title', 200)), (e->>'date')::date, 'beste_schule', left(e->>'subject', 60))
          returning id into mapped;
        insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
          values (con.id, kind, e->>'external_id', mapped, e->>'version');
      else
        update public.tasks set title = app_private.clean_title(left(e->>'title', 200)), due_on = (e->>'date')::date, subject = left(e->>'subject', 60), updated_at = now()
          where id = mapped and status <> 'done';
        update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
          where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
      end if;
    else
      if mapped is null then
        select ev.id into mapped from public.calendar_events ev where ev.owner_person_id = con.child_person_id and ev.source = 'beste_schule'
          and ev.event_date = (e->>'date')::date and ev.title = app_private.clean_title(left(e->>'title', 200)) limit 1;
        if mapped is not null then
          insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
            values (con.id, kind, e->>'external_id', mapped, e->>'version') on conflict do nothing;
        end if;
      end if;
      if mapped is null then
        insert into public.calendar_events(owner_person_id, title, all_day, event_date, visibility, source, subject)
          values (con.child_person_id, app_private.clean_title(left(e->>'title', 200)), true, (e->>'date')::date, 'family', 'beste_schule', left(e->>'subject', 60))
          returning id into mapped;
        insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
          values (con.id, kind, e->>'external_id', mapped, e->>'version');
      else
        update public.calendar_events set title = app_private.clean_title(left(e->>'title', 200)), event_date = (e->>'date')::date, subject = left(e->>'subject', 60)
          where id = mapped;
        update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
          where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
      end if;
      perform app_private.ensure_learning_plan(mapped);
    end if;
    n := n + 1;
  end loop;
  -- Vanished in this window: drop open tasks and events (done tasks stay as a record).
  delete from public.tasks t using public.external_resource_mappings m
    where m.connection_id = con.id and m.resource_kind = 'homework' and m.internal_id = t.id and not (m.external_id = any(seen))
      and t.status <> 'done' and t.due_on between p_from and p_to
      and not exists (select 1 from public.external_resource_mappings m2 where m2.connection_id = con.id and m2.internal_id = t.id and m2.external_id = any(seen));
  delete from public.calendar_events ev using public.external_resource_mappings m
    where m.connection_id = con.id and m.resource_kind = 'exam' and m.internal_id = ev.id and not (m.external_id = any(seen))
      and ev.event_date between p_from and p_to
      and not exists (select 1 from public.external_resource_mappings m2 where m2.connection_id = con.id and m2.internal_id = ev.id and m2.external_id = any(seen));
  delete from public.external_resource_mappings m where m.connection_id = con.id and m.resource_kind in ('homework', 'exam')
    and not exists (select 1 from public.tasks t where t.id = m.internal_id) and not exists (select 1 from public.calendar_events ev where ev.id = m.internal_id);
  update public.integration_connections set last_synced_at = now(), last_error = null, status = 'connected', updated_at = now() where id = con.id;
  return n;
end;
$$;

revoke all on function public.srv_apply_beste_items(uuid, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.srv_apply_beste_items(uuid, date, date, jsonb) to service_role;
