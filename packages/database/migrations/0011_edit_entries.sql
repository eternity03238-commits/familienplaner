-- 0011_edit_entries.sql — Change an entry instead of deleting and re-adding it.
-- * update_event: title, time, place and who sees it (only manual entries; owner or guardian; not from child devices).
-- * set_event_audience: who sees one event or its whole series ('private' | 'adults' | 'family').
-- * update_task: title and due date; guardians only (rule 11: children never change deadlines; the 0003 trigger stays).
-- Rollback: packages/database/rollback/0011_edit_entries.down.sql

create or replace function app_private.check_event_edit(p_event uuid) returns public.calendar_events
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or ev.source <> 'manual'
     or (ev.owner_person_id is distinct from me and not app_private.is_verified_guardian(ev.owner_person_id, me))
     or exists (select 1 from public.child_devices d where d.auth_user_id = auth.uid()) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return ev;
end;
$$;
revoke all on function app_private.check_event_edit(uuid) from public, anon, authenticated;

create or replace function public.update_event(
  p_event uuid, p_title text, p_all_day boolean, p_date date, p_starts_at timestamptz, p_ends_at timestamptz,
  p_location text, p_audience text
) returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events := app_private.check_event_edit(p_event);
begin
  if p_audience is null or p_audience not in ('private', 'adults', 'family') then raise exception 'Unknown audience' using errcode = '22023'; end if;
  if p_all_day then
    if p_date is null or p_starts_at is not null or p_ends_at is not null then raise exception 'All-day events need only a date' using errcode = '22023'; end if;
  elsif p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at or p_ends_at - p_starts_at > interval '14 days' then
    raise exception 'Invalid time range' using errcode = '22023';
  end if;
  if char_length(coalesce(p_location, '')) > 200 then raise exception 'Location too long' using errcode = '22023'; end if;
  update public.calendar_events set title = app_private.clean_title(p_title), location = nullif(btrim(coalesce(p_location, '')), ''),
    all_day = p_all_day, event_date = case when p_all_day then p_date end,
    starts_at = case when p_all_day then null else p_starts_at end, ends_at = case when p_all_day then null else p_ends_at end,
    visibility = p_audience
    where id = ev.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.updated', 'calendar_event', ev.id);
end;
$$;

create or replace function public.set_event_audience(p_event uuid, p_audience text, p_whole_series boolean default false)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events := app_private.check_event_edit(p_event); n integer;
begin
  if p_audience is null or p_audience not in ('private', 'adults', 'family') then raise exception 'Unknown audience' using errcode = '22023'; end if;
  update public.calendar_events set visibility = p_audience
    where source = 'manual' and owner_person_id = ev.owner_person_id
      and (id = ev.id or (p_whole_series and ev.series_id is not null and series_id = ev.series_id));
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.audience_' || p_audience, 'calendar_event', ev.id);
  return n;
end;
$$;

create or replace function public.update_task(p_task uuid, p_title text, p_due_on date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not app_private.is_verified_guardian(t.child_person_id, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  update public.tasks set title = app_private.clean_title(p_title), due_on = p_due_on, updated_at = now() where id = t.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.updated', 'task', t.id);
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'public.update_event(uuid, text, boolean, date, timestamptz, timestamptz, text, text)',
    'public.set_event_audience(uuid, text, boolean)', 'public.update_task(uuid, text, date)'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Photo → tasks (ADR-0009): every model call is counted per person and capped at 20 per day.
-- Called by the server route with the user's own token, so the database decides who is signed in.
create or replace function public.use_ai_photo_quota() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); n integer;
begin
  select count(*) into n from public.audit_events
    where actor_person_id = me and action = 'ai.photo_read' and occurred_at > now() - interval '1 day';
  if n >= 20 then raise exception 'AI photo quota reached' using errcode = '54000'; end if;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'ai.photo_read', 'person', me);
  return 19 - n;
end;
$$;
revoke all on function public.use_ai_photo_quota() from public, anon, service_role;
grant execute on function public.use_ai_photo_quota() to authenticated;
