-- 0010_audience_and_child_tasks.sql
-- 1) Who sees an event: 'private' (only me), 'adults' (the grown-ups of my family), 'family' (everyone incl. children).
--    Per Google calendar the owner picks one of the three (default: only me).
-- 2) Children enter tasks themselves from their device: for themselves (e.g. homework) or as a request to a parent.
--    Rule 11 stays: children never change existing tasks except ticking them off (0003 trigger), they only add new ones,
--    marked provenance 'child' and created_by, so parents always see where an entry came from.
-- Rollback: packages/database/rollback/0010_audience_and_child_tasks.down.sql

-- 1) Audience ------------------------------------------------------------------------------------------------------
alter table public.calendar_events drop constraint calendar_events_visibility_known;
alter table public.calendar_events add constraint calendar_events_visibility_known
  check (visibility in ('private', 'shared_child', 'family', 'adults')) not valid;
alter table public.calendar_events validate constraint calendar_events_visibility_known;

-- True if the signed-in person is a grown-up (adult/guardian) in a family that p_person also belongs to.
create or replace function app_private.adult_shares_family(p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_memberships a
    join public.family_memberships b on b.family_id = a.family_id
    where a.person_id = app_private.current_person_id() and a.role in ('adult', 'guardian') and b.person_id = p_person
  );
$$;
revoke all on function app_private.adult_shares_family(uuid) from public, anon;
grant execute on function app_private.adult_shares_family(uuid) to authenticated;

drop policy calendar_owner_read on public.calendar_events;
create policy calendar_owner_read on public.calendar_events for select to authenticated
  using (owner_person_id = app_private.current_person_id()
         or app_private.is_my_child(owner_person_id)
         or (visibility = 'family' and app_private.shares_family(owner_person_id))
         or (visibility = 'adults' and app_private.adult_shares_family(owner_person_id))
         or (visibility = 'shared_child' and app_private.can_access_child(owner_person_id, 'schedule'::public.access_scope, 'read'::public.access_capability)));

alter table public.connection_calendars add column audience text not null default 'private'
  check (audience in ('private', 'adults', 'family'));
update public.connection_calendars set audience = 'family' where share_with_family;
-- share_with_family stays as a mirror (audience = 'family') so app versions before this migration keep working.

-- Replaces the imported events of one connection inside [p_from, p_to) with p_events (idempotent).
-- p_events: [{external_id, calendar_id, version, title, location, all_day, event_date, starts_at, ends_at}]
create or replace function public.srv_apply_google_events(p_connection uuid, p_from timestamptz, p_to timestamptz, p_events jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; e jsonb; mapped uuid; n integer := 0; seen text[] := '{}'; vis text;
begin
  select * into con from public.integration_connections where id = p_connection and revoked_at is null for update;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 2000 then raise exception 'invalid events' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    seen := seen || (e->>'external_id');
    -- Visibility follows the owner's choice per Google calendar (default: only the owner sees it).
    vis := coalesce((select case cc.audience when 'family' then 'family' when 'adults' then 'adults' else 'private' end
                     from public.connection_calendars cc where cc.connection_id = con.id and cc.external_calendar_id = e->>'calendar_id'), 'private');
    select internal_id into mapped from public.external_resource_mappings
      where connection_id = con.id and resource_kind = 'calendar_event' and external_id = e->>'external_id';
    if mapped is null then
      insert into public.calendar_events(owner_person_id, title, location, all_day, event_date, starts_at, ends_at, visibility, source)
        values (con.owner_person_id, left(e->>'title', 500), left(nullif(e->>'location', ''), 500), (e->>'all_day')::boolean,
                (e->>'event_date')::date, (e->>'starts_at')::timestamptz, (e->>'ends_at')::timestamptz, vis, 'google_calendar')
        returning id into mapped;
      insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
        values (con.id, 'calendar_event', e->>'external_id', mapped, e->>'version');
    else
      update public.calendar_events set title = left(e->>'title', 500), location = left(nullif(e->>'location', ''), 500),
        all_day = (e->>'all_day')::boolean, event_date = (e->>'event_date')::date,
        starts_at = (e->>'starts_at')::timestamptz, ends_at = (e->>'ends_at')::timestamptz, visibility = vis
        where id = mapped;
      update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
        where connection_id = con.id and resource_kind = 'calendar_event' and external_id = e->>'external_id';
    end if;
    n := n + 1;
  end loop;
  -- Events of this connection in the window that Google no longer returns were deleted or moved out.
  with gone as (
    delete from public.external_resource_mappings m
    using public.calendar_events ev
    where m.connection_id = con.id and m.resource_kind = 'calendar_event' and m.internal_id = ev.id
      and not (m.external_id = any(seen))
      and coalesce(ev.starts_at, ev.event_date::timestamptz) >= p_from and coalesce(ev.starts_at, ev.event_date::timestamptz) < p_to
    returning m.internal_id
  )
  delete from public.calendar_events where id in (select internal_id from gone);
  insert into public.sync_runs(connection_id, outcome, ended_at) values (con.id, 'ok', now());
  update public.integration_connections set last_synced_at = now(), last_error = null, status = 'connected', updated_at = now() where id = con.id;
  return n;
end;
$$;

create or replace function public.set_calendar_audience(p_connection uuid, p_calendar text, p_audience text)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); n integer;
begin
  if p_audience is null or p_audience not in ('private', 'adults', 'family') then raise exception 'Unknown audience' using errcode = '22023'; end if;
  update public.connection_calendars cc set audience = p_audience, share_with_family = (p_audience = 'family'), updated_at = now()
    from public.integration_connections c
    where cc.connection_id = p_connection and cc.external_calendar_id = p_calendar
      and c.id = cc.connection_id and c.owner_person_id = me and c.revoked_at is null;
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.calendar_events ev set visibility = p_audience
    from public.external_resource_mappings m
    where m.connection_id = p_connection and m.resource_kind = 'calendar_event' and m.internal_id = ev.id
      and left(m.external_id, char_length(p_calendar) + 1) = p_calendar || ':';
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, 'calendar.audience_' || p_audience, 'integration_connection', p_connection);
  return n;
end;
$$;

-- Older app versions call this; it now maps onto the audience.
create or replace function public.set_calendar_family_visible(p_connection uuid, p_calendar text, p_visible boolean)
returns integer language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_visible is null then raise exception 'Missing choice' using errcode = '22023'; end if;
  return public.set_calendar_audience(p_connection, p_calendar, case when p_visible then 'family' else 'private' end);
end;
$$;

-- 2) Tasks entered by children --------------------------------------------------------------------------------------
alter table public.tasks add column created_by_person_id uuid references public.persons(id) on delete set null;
create index tasks_created_by_idx on public.tasks(created_by_person_id) where created_by_person_id is not null;
-- Whoever entered a task can read it (a child sees the requests it sent to a parent).
create policy task_creator_read on public.tasks for select to authenticated
  using (created_by_person_id is not null and created_by_person_id = app_private.current_person_id());

-- A child adds a task for itself, or asks a grown-up of its family to do something. Due date optional, max one year.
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
  insert into public.tasks(child_person_id, title, due_on, provenance, created_by_person_id)
    values (p_for, app_private.clean_title(p_title), p_due_on, 'child', me) returning id into t;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_for = me then 'task.added_by_child' else 'task.requested_by_child' end, 'task', t);
  return t;
end;
$$;

-- Parents set created_by too (so the UI can tell who entered what).
create or replace function public.add_task(p_child uuid, p_title text, p_due_on date default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t uuid;
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  insert into public.tasks(child_person_id, title, due_on, provenance, created_by_person_id)
    values (p_child, app_private.clean_title(p_title), p_due_on, 'manual', me) returning id into t;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.added', 'task', t);
  return t;
end;
$$;

-- Delete: guardians as before; additionally a child removes its own entries, a parent removes requests sent to them.
create or replace function public.delete_task(p_task uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not (
       app_private.is_verified_guardian(t.child_person_id, me)
       or (t.provenance = 'child' and t.created_by_person_id = me)
       or (t.provenance = 'child' and t.child_person_id = me)
     ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.deleted', 'task', p_task);
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'public.set_calendar_audience(uuid, text, text)', 'public.set_calendar_family_visible(uuid, text, boolean)',
    'public.add_task_by_child(uuid, text, date)', 'public.add_task(uuid, text, date)', 'public.delete_task(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) to service_role;
