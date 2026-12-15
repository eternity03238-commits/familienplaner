-- 0006_quick_entry.sql — Parents enter appointments and tasks themselves (Sprint 1, "Schnell eintragen").
--
-- Still no direct table writes for clients: every change goes through a SECURITY DEFINER function with a fixed
-- search_path, explicit EXECUTE grants, validation and an audit entry (CLAUDE.md rules 3, 11, 14).
--   * add_event: for yourself (private or visible to the whole family) or for your own child.
--   * add_task / delete_task: guardians only; children can only tick their own task off (set_task_done).
--   * delete_event: only manually entered events (never imported Google events) of yourself or your child.
--   * New visibility 'family': every member of a family the owner belongs to can read the event.
-- Rollback: packages/database/rollback/0006_quick_entry.down.sql

alter table public.calendar_events add constraint calendar_events_visibility_known
  check (visibility in ('private', 'shared_child', 'family')) not valid;
alter table public.calendar_events validate constraint calendar_events_visibility_known;

-- Does the signed-in person share a family with `p_person`?
create or replace function app_private.shares_family(p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_memberships a
    join public.family_memberships b on b.family_id = a.family_id
    where a.person_id = app_private.current_person_id() and b.person_id = p_person
  );
$$;
revoke all on function app_private.shares_family(uuid) from public, anon;
grant execute on function app_private.shares_family(uuid) to authenticated;

drop policy calendar_owner_read on public.calendar_events;
create policy calendar_owner_read on public.calendar_events for select to authenticated
  using (owner_person_id = app_private.current_person_id()
         or app_private.is_my_child(owner_person_id)
         or (visibility = 'family' and app_private.shares_family(owner_person_id))
         or (visibility = 'shared_child' and app_private.can_access_child(owner_person_id, 'schedule'::public.access_scope, 'read'::public.access_capability)));

create or replace function app_private.clean_title(p_title text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 1 or char_length(v) > 200 then
    raise exception 'Title must be 1 to 200 characters' using errcode = '22023';
  end if;
  return v;
end;
$$;
revoke all on function app_private.clean_title(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- events
create or replace function public.add_event(
  p_owner uuid, p_title text, p_all_day boolean, p_date date, p_starts_at timestamptz, p_ends_at timestamptz,
  p_location text default null, p_for_family boolean default false
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev uuid; vis text;
begin
  if p_owner is distinct from me and not app_private.is_verified_guardian(p_owner, me) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.child_devices d where d.auth_user_id = auth.uid()) then
    raise exception 'Children cannot add events yet' using errcode = '42501';
  end if;
  if p_all_day then
    if p_date is null or p_starts_at is not null or p_ends_at is not null then raise exception 'All-day events need only a date' using errcode = '22023'; end if;
  else
    if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at - p_starts_at > interval '14 days' then
      raise exception 'Invalid time range' using errcode = '22023';
    end if;
  end if;
  if char_length(coalesce(p_location, '')) > 200 then raise exception 'Location too long' using errcode = '22023'; end if;
  -- Own events: private or for the whole family. Events of a child are visible to its guardians anyway.
  vis := case when p_owner = me and p_for_family then 'family' else 'private' end;
  insert into public.calendar_events(owner_person_id, title, location, all_day, event_date, starts_at, ends_at, visibility, source)
    values (p_owner, app_private.clean_title(p_title), nullif(btrim(coalesce(p_location, '')), ''), p_all_day,
            case when p_all_day then p_date end, case when p_all_day then null else p_starts_at end,
            case when p_all_day then null else p_ends_at end, vis, 'manual')
    returning id into ev;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.added', 'calendar_event', ev);
  return ev;
end;
$$;

create or replace function public.delete_event(p_event uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or ev.source <> 'manual'
     or (ev.owner_person_id is distinct from me and not app_private.is_verified_guardian(ev.owner_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  delete from public.calendar_events where id = p_event;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.deleted', 'calendar_event', p_event);
end;
$$;

-- ---------------------------------------------------------------- tasks
create or replace function public.add_task(p_child uuid, p_title text, p_due_on date default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t uuid;
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  insert into public.tasks(child_person_id, title, due_on, provenance) values (p_child, app_private.clean_title(p_title), p_due_on, 'manual')
    returning id into t;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.added', 'task', t);
  return t;
end;
$$;

-- The child itself or a guardian ticks a task off (or reopens it). Nothing else changes (0003 trigger still applies).
create or replace function public.set_task_done(p_task uuid, p_done boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or (t.child_person_id is distinct from me and not app_private.is_verified_guardian(t.child_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if t.status = 'cancelled' then raise exception 'Task is cancelled' using errcode = '22023'; end if;
  update public.tasks set status = case when p_done then 'done'::public.task_status else 'open'::public.task_status end, updated_at = now() where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_done then 'task.done' else 'task.reopened' end, 'task', p_task);
end;
$$;

create or replace function public.delete_task(p_task uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not app_private.is_verified_guardian(t.child_person_id, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.deleted', 'task', p_task);
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'public.add_event(uuid, text, boolean, date, timestamptz, timestamptz, text, boolean)', 'public.delete_event(uuid)',
    'public.add_task(uuid, text, date)', 'public.set_task_done(uuid, boolean)', 'public.delete_task(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
