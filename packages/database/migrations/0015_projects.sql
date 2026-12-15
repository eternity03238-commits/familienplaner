-- 0015_projects.sql — Projects planned step by step together with the child (ADR-0013).
-- A project is an ordinary task (e.g. "Geschichte: Referat Römer", due 18.12.); its steps are tasks with
-- parent_task_id, so read rules (RLS) are exactly those of tasks. The child or a guardian saves the step list;
-- open steps are replaced, done steps stay. Step dates may never lie after the project's own deadline, and the
-- deadline itself is not changed here (guard 11: children do not move deadlines).
-- Why not the unused 0001 tables projects/project_steps: their steps have no dates, so they would not show up in
-- "Heute zu tun", the evening reminder or the parents' planning; tasks already do all of that.
-- Rollback: packages/database/rollback/0015_projects.down.sql

alter table public.tasks add column parent_task_id uuid references public.tasks(id) on delete cascade;
create index tasks_parent_idx on public.tasks(parent_task_id) where parent_task_id is not null;

create or replace function public.plan_project(p_task uuid, p_steps jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks; e jsonb; d date; v_title text; n integer := 0;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or not (t.child_person_id = me or app_private.is_verified_guardian(t.child_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if t.parent_task_id is not null or t.plan_event_id is not null or t.series_id is not null then
    raise exception 'Not a project' using errcode = '22023';
  end if;
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 8 then raise exception 'invalid steps' using errcode = '22023'; end if;
  if (select count(*) from public.audit_events where actor_person_id = me and action = 'project.planned' and occurred_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many changes today' using errcode = '54000';
  end if;
  delete from public.tasks where parent_task_id = t.id and status <> 'done';
  for e in select * from jsonb_array_elements(p_steps) loop
    v_title := app_private.clean_title(left(e->>'title', 120));
    d := (e->>'due_on')::date;
    if d is null or d < current_date - 1 or (t.due_on is not null and d > t.due_on) or d > current_date + 366 then
      raise exception 'Step date out of range' using errcode = '22023';
    end if;
    if exists (select 1 from public.tasks where parent_task_id = t.id and tasks.title = v_title) then continue; end if;
    insert into public.tasks(child_person_id, title, due_on, provenance, subject, parent_task_id, created_by_person_id)
      values (t.child_person_id, v_title, d, 'project_step', t.subject, t.id, me);
    n := n + 1;
  end loop;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id, metadata)
    values (me, 'project.planned', 'task', t.id, jsonb_build_object('steps', n));
  return n;
end;
$$;
revoke all on function public.plan_project(uuid, jsonb) from public, anon, service_role;
grant execute on function public.plan_project(uuid, jsonb) to authenticated;
