-- 0026_tidy_topics_no_double.sql (6.12.2026)
-- 1. Topics in learning-step titles are cut at a word with "…" (not mid-word after 60 characters); open steps of
--    upcoming tests are re-planned once with the new titles, done steps stay.
-- 2. A child cannot add the same task twice for the same person and day (database guard behind the photo check).
-- 3. The full text from the homework diary is kept: a test's topic may be up to 2000 characters (was 300); the app
--    shows it as the content below a short heading.
-- Rollback: packages/database/rollback/0026_tidy_topics_no_double.down.sql

alter table public.calendar_events drop constraint if exists calendar_events_topic_check;
alter table public.calendar_events add constraint calendar_events_topic_check check (topic is null or char_length(topic) <= 2000);

-- One line, no control characters, at most 2000 characters; empty → null.
create or replace function app_private.clean_topic(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 2000), '');
$$;

revoke all on function app_private.clean_topic(text) from public, anon, authenticated;

create or replace function public.add_exam_topic(p_event uuid, p_topic text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events; t text := app_private.clean_topic(p_topic); merged text;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not (ev.owner_person_id = me or app_private.is_verified_guardian(ev.owner_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if not ev.all_day or ev.event_date is null or not exists (select 1 from public.tasks where plan_event_id = ev.id) then
    raise exception 'Not a test with a learning plan' using errcode = '22023';
  end if;
  if t is null then return 0; end if;
  merged := case when ev.topic is null then t
                 when position(lower(t) in lower(ev.topic)) > 0 then ev.topic
                 when position(lower(ev.topic) in lower(t)) > 0 then t
                 else left(ev.topic || ' · ' || t, 2000) end;
  if merged is not distinct from ev.topic then return 0; end if;
  update public.calendar_events set topic = merged, plan_for = null where id = ev.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'exam.topic_added', 'calendar_event', ev.id);
  return app_private.ensure_learning_plan(ev.id);
end;
$$;

revoke all on function public.add_exam_topic(uuid, text) from public, anon, service_role;
grant execute on function public.add_exam_topic(uuid, text) to authenticated;

create or replace function app_private.short_topic(p text, n integer) returns text
language sql immutable set search_path = '' as $$
  select case when p is null then null
              when char_length(p) <= n then p
              else rtrim(regexp_replace(left(p, n), '[\s,;·–-]+[^\s,;·–-]*$', ''), ' ,;·–-') || ' …' end;
$$;
revoke all on function app_private.short_topic(text, integer) from public, anon, authenticated;

create or replace function app_private.ensure_learning_plan(p_event uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare ev public.calendar_events; today date := (now() at time zone 'Europe/Berlin')::date; days integer;
  subj text; label text; t text; big boolean; steps text[]; offs integer[]; i integer; d date; n integer := 0;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not ev.all_day or ev.event_date is null then return 0; end if;
  if ev.plan_for is not distinct from ev.event_date then return 0; end if;            -- already planned for this date
  days := ev.event_date - today;                                                       -- study days: today … day before
  subj := coalesce(nullif(ev.subject, ''), 'Klassenarbeit');
  big := ev.title not ilike 'Test%';                                                   -- Klassenarbeit/Klausur vs. short test
  label := case when big then '-Arbeit: ' else '-Test: ' end;
  t := app_private.short_topic(ev.topic, 60);                                          -- the announced topic, cut at a word
  if days <= 0 then steps := '{}';
  elsif days = 1 then steps := array[coalesce('Wiederholen: ' || t, 'Wiederholen und Probetest')]; offs := array[1];
  elsif days = 2 then steps := array[coalesce('Üben: ' || t, 'Stoff sammeln und üben'), 'Probetest und Lücken schließen']; offs := array[2, 1];
  elsif days = 3 or not big then
    steps := array[coalesce('Was kommt dran? ' || t, 'Stoff sammeln: Was kommt dran?'), coalesce('Üben: ' || t, 'Üben'), 'Probetest und Lücken schließen'];
    offs := array[least(4, days), 2, 1];
  elsif days < 6 then
    steps := array[coalesce('Was kommt dran? ' || t, 'Stoff sammeln: Was kommt dran?'), coalesce('Üben: ' || t, 'Üben'), 'Üben Teil 2', 'Probetest und Lücken schließen'];
    offs := array[least(5, days), 3, 2, 1];
  else
    steps := array[coalesce('Was kommt dran? ' || t, 'Stoff sammeln: Was kommt dran?'), 'Hefter und Buch durchgehen', coalesce('Üben: ' || t, 'Üben'), 'Üben Teil 2', 'Probetest und Lücken schließen'];
    offs := array[least(7, days), 5, 3, 2, 1];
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

create or replace function public.add_task_by_child(p_for uuid, p_title text, p_due_on date default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t uuid;
begin
  if not exists (select 1 from public.family_memberships where person_id = me and role = 'child') then
    raise exception 'Only children use this; parents use add_task' using errcode = '42501';
  end if;
  if p_for is distinct from me and not exists (
    select 1 from public.family_memberships a join public.family_memberships b on b.family_id = a.family_id
    where a.person_id = me and b.person_id = p_for and b.role in ('adult', 'guardian')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  if (select count(*) from public.tasks where created_by_person_id = me and created_at > now() - interval '1 day') >= 40 then
    raise exception 'Too many new tasks today' using errcode = '54000';
  end if;
  -- 0026: the same entry for the same person and day is not added twice (a second photo, a double tap):
  -- the existing open task is returned instead, so the call stays idempotent.
  select id into t from public.tasks
    where child_person_id = p_for and status = 'open' and due_on is not distinct from p_due_on
      and lower(regexp_replace(title, '\s+', ' ', 'g')) = lower(regexp_replace(app_private.clean_title(p_title), '\s+', ' ', 'g'))
    limit 1;
  if t is not null then return t; end if;
  insert into public.tasks(child_person_id, title, due_on, provenance, created_by_person_id)
    values (p_for, app_private.clean_title(p_title), p_due_on, 'child', me) returning id into t;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_for = me then 'task.added_by_child' else 'task.requested_by_child' end, 'task', t);
  return t;
end;
$$;


-- Re-plan open steps of upcoming tests that have a topic, once, so their titles use the new cut.
update public.calendar_events set plan_for = null
  where topic is not null and event_date > (now() at time zone 'Europe/Berlin')::date
    and exists (select 1 from public.tasks where plan_event_id = calendar_events.id);
select app_private.ensure_learning_plan(id) from public.calendar_events
  where topic is not null and plan_for is null and event_date > (now() at time zone 'Europe/Berlin')::date
    and all_day;
