-- 0023_adult_family_tasks.sql — Tasks for adults and for the whole family (Sprint 2 feedback).
-- Until now tasks could only be given to children; the quick entry silently turned an adult's or the family's
-- "Aufgabe" into a calendar event. Now:
-- * an adult may give a task to itself, to another adult of the same family, or (as before) to its verified children;
-- * an adult may edit and delete its own tasks and tasks it gave to another adult of the family;
-- * "die ganze Familie" = one task per family member (the app calls add_task per person; each person ticks off its own).
-- Children keep using add_task_by_child; guardians' rules for children are unchanged.
-- Rollback: packages/database/rollback/0023_adult_family_tasks.down.sql

-- May the signed-in adult give a task to p_target?
create or replace function app_private.may_assign_task(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with me as (select app_private.current_person_id() as pid)
  select exists (select 1 from me where me.pid is not null and (
    app_private.is_verified_guardian(p_target, me.pid)
    or exists (select 1 from public.family_memberships a join public.family_memberships b on b.family_id = a.family_id
               where a.person_id = me.pid and a.role in ('adult', 'guardian') and b.person_id = p_target and b.role in ('adult', 'guardian'))));
$$;
-- Is this an adult's own task, or one the signed-in adult gave to another adult of the family?
create or replace function app_private.adult_owns_task(p_owner uuid, p_creator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with me as (select app_private.current_person_id() as pid)
  select exists (select 1 from me where me.pid is not null
    and exists (select 1 from public.family_memberships where person_id = me.pid and role in ('adult', 'guardian'))
    and exists (select 1 from public.family_memberships where person_id = p_owner and role in ('adult', 'guardian'))
    and (p_owner = me.pid or (p_creator = me.pid and app_private.adult_shares_family(p_owner))));
$$;
revoke all on function app_private.may_assign_task(uuid) from public, anon, authenticated;
revoke all on function app_private.adult_owns_task(uuid, uuid) from public, anon, authenticated;

create or replace function app_private.tasks_actor_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if auth.uid() is null then return new; end if;
  actor := app_private.current_person_id();
  -- Only children are restricted (0023: adults now own tasks too and may edit them).
  if actor is not null and actor = old.child_person_id
     and exists (select 1 from public.family_memberships where person_id = actor and role = 'child') and (
       new.status = 'cancelled'
       or (to_jsonb(new) - 'status' - 'updated_at' - 'done_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'done_at')
     ) then
    raise exception 'Children may only mark their own tasks open or done' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.tasks_actor_guard() from public, anon, authenticated;

create or replace function public.add_task(p_child uuid, p_title text, p_due_on date default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t uuid;
begin
  if not app_private.may_assign_task(p_child) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  insert into public.tasks(child_person_id, title, due_on, provenance, created_by_person_id)
    values (p_child, app_private.clean_title(p_title), p_due_on, 'manual', me) returning id into t;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.added', 'task', t);
  return t;
end;
$$;

create or replace function public.add_task_series(p_child uuid, p_title text, p_first_due date, p_repeat text, p_until date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); series uuid := gen_random_uuid(); k integer := 0; n integer := 0; occ date;
begin
  if not app_private.may_assign_task(p_child) then raise exception 'Forbidden' using errcode = '42501'; end if;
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

create or replace function public.update_task(p_task uuid, p_title text, p_due_on date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not (app_private.is_verified_guardian(t.child_person_id, me) or app_private.adult_owns_task(t.child_person_id, t.created_by_person_id)) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_due_on is not null and (p_due_on < current_date - 1 or p_due_on > current_date + 366) then
    raise exception 'Due date out of range' using errcode = '22023';
  end if;
  update public.tasks set title = app_private.clean_title(p_title), due_on = p_due_on, updated_at = now() where id = t.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.updated', 'task', t.id);
end;
$$;

create or replace function public.delete_task(p_task uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not (
       app_private.is_verified_guardian(t.child_person_id, me)
       or app_private.adult_owns_task(t.child_person_id, t.created_by_person_id)
       or (t.provenance = 'child' and t.created_by_person_id = me)
       or (t.provenance = 'child' and t.child_person_id = me)
     ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.deleted', 'task', p_task);
end;
$$;

create or replace function public.delete_task_series(p_series uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); child uuid; creator uuid; n integer;
begin
  select child_person_id, created_by_person_id into child, creator from public.tasks where series_id = p_series limit 1;
  if child is null or not (app_private.is_verified_guardian(child, me) or app_private.adult_owns_task(child, creator)) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where series_id = p_series and status <> 'done' and coalesce(due_on, current_date) >= current_date;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.series_deleted', 'task_series', p_series);
  return n;
end;
$$;
