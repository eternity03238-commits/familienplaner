-- 0027_merge_topics.sql (6.12.2026) — a test's topic is merged, never overwritten.
-- beste.schule syncs again and again: its topic must not wipe the longer text from the homework diary. And a second
-- photo of the same line (now readable in full) replaces the shorter version of that part instead of repeating it.
-- Rollback: packages/database/rollback/0027_merge_topics.down.sql

-- Parts are joined with " · ". A new part already contained → nothing; a part that starts like an existing one
-- (same first 40 characters) → the longer of the two stays; otherwise it is added. At most 2000 characters.
create or replace function app_private.merge_topic(p_old text, p_new text) returns text
language plpgsql immutable set search_path = '' as $$
declare parts text[]; i integer; hit boolean := false; k text;
begin
  if p_new is null then return p_old; end if;
  if p_old is null then return left(p_new, 2000); end if;
  if position(lower(p_new) in lower(p_old)) > 0 then return p_old; end if;
  if position(lower(p_old) in lower(p_new)) > 0 then return left(p_new, 2000); end if;
  parts := string_to_array(p_old, ' · ');
  k := left(lower(p_new), 40);
  for i in 1 .. array_length(parts, 1) loop
    if char_length(p_new) >= 20 and left(lower(parts[i]), 40) = k then
      if char_length(p_new) > char_length(parts[i]) then parts[i] := p_new; end if;
      hit := true;
    end if;
  end loop;
  if not hit then parts := parts || p_new; end if;
  return left(array_to_string(parts, ' · '), 2000);
end;
$$;
revoke all on function app_private.merge_topic(text, text) from public, anon, authenticated;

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
          -- 0027: merge, never overwrite – the text from the homework diary stays when beste.schule syncs again.
          topic = app_private.merge_topic(topic, app_private.clean_topic(e->>'topic')),
          plan_for = case when topic is distinct from app_private.merge_topic(topic, app_private.clean_topic(e->>'topic')) then null else plan_for end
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
  merged := app_private.merge_topic(ev.topic, t);
  if merged is not distinct from ev.topic then return 0; end if;
  update public.calendar_events set topic = merged, plan_for = null where id = ev.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'exam.topic_added', 'calendar_event', ev.id);
  return app_private.ensure_learning_plan(ev.id);
end;
$$;

revoke all on function public.add_exam_topic(uuid, text) from public, anon, service_role;
grant execute on function public.add_exam_topic(uuid, text) to authenticated;
