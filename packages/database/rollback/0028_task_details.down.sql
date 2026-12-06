-- Rollback of 0028_task_details.sql: back to the 3-parameter child entry of 0026; the length limit on details goes.
drop function if exists public.add_task_by_child(uuid, text, date, text);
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

revoke all on function public.add_task_by_child(uuid, text, date) from public, anon, service_role;
grant execute on function public.add_task_by_child(uuid, text, date) to authenticated;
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
alter table public.tasks drop constraint if exists tasks_details_len;  -- the column itself is from 0001 and stays
