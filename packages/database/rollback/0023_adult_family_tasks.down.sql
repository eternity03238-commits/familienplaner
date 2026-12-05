-- Rollback of 0023_adult_family_tasks.sql. Tasks of adults stay; only children can receive new ones again.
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

create or replace function public.delete_task_series(p_series uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); child uuid; n integer;
begin
  select child_person_id into child from public.tasks where series_id = p_series limit 1;
  if child is null or not app_private.is_verified_guardian(child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where series_id = p_series and status <> 'done' and coalesce(due_on, current_date) >= current_date;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'task.series_deleted', 'task_series', p_series);
  return n;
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
       or (to_jsonb(new) - 'status' - 'updated_at' - 'done_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'done_at')
     ) then
    raise exception 'Children may only mark their own tasks open or done' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop function if exists app_private.adult_owns_task(uuid, uuid);
drop function if exists app_private.may_assign_task(uuid);
