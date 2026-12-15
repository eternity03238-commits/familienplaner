-- 0024_topics_reassign_colors.sql — three family wishes (6.12.2026):
-- 1. beste.schule tests/Klassenarbeiten keep their announced topic; the learning plan is planned around it
--    (more steps for a Klassenarbeit than for a short test).
-- 2. Grown-ups can hand a task on to another family member ("umrouten"), e.g. a child's request to the other parent.
-- 3. Everyone picks their own colour in the Familien-Takt; no two members of a family share one.
-- Rollback: packages/database/rollback/0024_topics_reassign_colors.down.sql

-- ── 1. Topics ────────────────────────────────────────────────────────────────────────────────────────
alter table public.calendar_events add column topic text check (topic is null or char_length(topic) <= 300);

-- One line, no control characters, at most 300 characters; empty → null.
create or replace function app_private.clean_topic(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 300), '');
$$;
revoke all on function app_private.clean_topic(text) from public, anon, authenticated;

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
        insert into public.calendar_events(owner_person_id, title, all_day, event_date, visibility, source, subject, topic)
          values (con.child_person_id, app_private.clean_title(left(e->>'title', 200)), true, (e->>'date')::date, 'family', 'beste_schule', left(e->>'subject', 60), app_private.clean_topic(e->>'topic'))
          returning id into mapped;
        insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
          values (con.id, kind, e->>'external_id', mapped, e->>'version');
      else
        -- A new or changed topic re-plans the open learning steps (done ones stay).
        update public.calendar_events set title = app_private.clean_title(left(e->>'title', 200)), event_date = (e->>'date')::date, subject = left(e->>'subject', 60),
          topic = app_private.clean_topic(e->>'topic'),
          plan_for = case when topic is distinct from app_private.clean_topic(e->>'topic') then null else plan_for end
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

revoke all on function public.srv_apply_beste_items(uuid, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.srv_apply_beste_items(uuid, date, date, jsonb) to service_role;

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
  t := left(ev.topic, 60);                                                             -- the announced topic, short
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

-- ── 2. Hand a task on ────────────────────────────────────────────────────────────────────────────────
-- A grown-up moves a task (a repeating one: all its open copies from today) to another member they may give tasks to.
-- Both the current and the new owner must be in the caller's family; children cannot use this.
create or replace function public.reassign_task(p_task uuid, p_to uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); fam uuid := app_private.adult_family(me); t public.tasks; n integer;
begin
  if fam is null then raise exception 'Forbidden' using errcode = '42501'; end if;
  select * into t from public.tasks where id = p_task;
  if t.id is null or t.status = 'cancelled'
     or not exists (select 1 from public.family_memberships where family_id = fam and person_id = t.child_person_id)
     or not exists (select 1 from public.family_memberships where family_id = fam and person_id = p_to)
     or not app_private.may_assign_task(p_to) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if t.child_person_id = p_to then return 0; end if;
  if t.series_id is null then
    update public.tasks set child_person_id = p_to, updated_at = now() where id = t.id;
  else
    update public.tasks set child_person_id = p_to, updated_at = now()
      where series_id = t.series_id and child_person_id = t.child_person_id and status = 'open' and (due_on is null or due_on >= current_date);
  end if;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id, metadata)
    values (me, 'task.reassigned', 'task', t.id, jsonb_build_object('moved', n));
  return n;
end;
$$;
revoke all on function public.reassign_task(uuid, uuid) from public, anon, service_role;
grant execute on function public.reassign_task(uuid, uuid) to authenticated;

-- ── 3. Takt colours ──────────────────────────────────────────────────────────────────────────────────
alter table public.persons add column takt_color text check (takt_color in ('violet', 'tangerine', 'coral', 'lilac', 'teal', 'green'));

-- Pick (or clear with null) a colour for oneself, or as guardian for one's child. Taken in the family → 23505.
create or replace function public.set_takt_color(p_person uuid, p_color text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  if not (p_person = me or app_private.is_verified_guardian(p_person, me)) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_color is not null and p_color not in ('violet', 'tangerine', 'coral', 'lilac', 'teal', 'green') then
    raise exception 'Unknown colour' using errcode = '22023';
  end if;
  if p_color is not null and exists (
    select 1 from public.family_memberships a join public.family_memberships b on b.family_id = a.family_id
      join public.persons p on p.id = b.person_id
    where a.person_id = p_person and b.person_id <> p_person and p.takt_color = p_color
  ) then raise exception 'Colour taken in this family' using errcode = '23505'; end if;
  update public.persons set takt_color = p_color where id = p_person;
end;
$$;
revoke all on function public.set_takt_color(uuid, text) from public, anon, service_role;
grant execute on function public.set_takt_color(uuid, text) to authenticated;

-- Everyone in the caller's families with their chosen colour (persons rows of partners are not readable directly).
create or replace function public.family_takt_colors() returns table(person_id uuid, color text)
language sql stable security definer set search_path = '' as $$
  select distinct p.id, p.takt_color from public.family_memberships mine
    join public.family_memberships m on m.family_id = mine.family_id
    join public.persons p on p.id = m.person_id
  where mine.person_id = app_private.current_person_id() and p.takt_color is not null;
$$;
revoke all on function public.family_takt_colors() from public, anon, service_role;
grant execute on function public.family_takt_colors() to authenticated;
