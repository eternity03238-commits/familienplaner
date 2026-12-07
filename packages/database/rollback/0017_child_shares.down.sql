-- Rollback of 0017_child_shares.sql. Grants already issued stay valid until revoked.
drop function if exists public.my_shared_children();
drop function if exists public.revoke_child_share(uuid, uuid);
drop function if exists public.child_shares(uuid);
drop function if exists public.accept_child_share(text, text);
drop function if exists public.create_child_share(uuid, text[], boolean, date);
create or replace function app_private.access_grants_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := app_private.current_person_id();
begin
  if tg_op = 'INSERT' then
    if not app_private.is_verified_guardian(new.subject_person_id, new.granted_by) then
      raise exception 'Grants can only be issued by a verified guardian of the child' using errcode = '42501';
    end if;
    if auth.uid() is not null and new.granted_by is distinct from actor then
      raise exception 'A grant can only be issued in the name of the signed-in guardian' using errcode = '42501';
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'revoked_at') is distinct from (to_jsonb(old) - 'revoked_at') then
    raise exception 'Grants are immutable; revoke and issue a new grant' using errcode = '23514';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'Revocation of a grant is final' using errcode = '23514';
  end if;
  if auth.uid() is not null and not app_private.is_verified_guardian(old.subject_person_id, actor) then
    raise exception 'Only a verified guardian may revoke a grant' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.access_grants_guard() from public, anon, authenticated;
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
drop table if exists app_private.child_share_invites;
