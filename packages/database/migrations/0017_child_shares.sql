-- 0017_child_shares.sql — Patchwork: share one child with a person outside the family (Sprint 2, C; ADR-0014).
-- A verified guardian creates a single-use invite link for one child with chosen areas (school, tasks, exams,
-- projects, schedule), read or read+write, optionally until a date. Whoever accepts (own Google account, own or no
-- family) receives access_grants for exactly those areas; they never become a family member and see nothing else
-- of the family. Guardians list and revoke shares; revocation is final (0003 guard). Everything is audited.
-- Rollback: packages/database/rollback/0017_child_shares.down.sql

create table app_private.child_share_invites (
  id uuid primary key default gen_random_uuid(),
  child_person_id uuid not null references public.persons(id) on delete cascade,
  token_hash bytea not null unique,
  scopes public.access_scope[] not null check (cardinality(scopes) between 1 and 6),
  capability public.access_capability not null,
  grant_until timestamptz,
  created_by uuid not null references public.persons(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz, used_by uuid references public.persons(id) on delete set null,
  created_at timestamptz not null default now()
);
revoke all on app_private.child_share_invites from public, anon, authenticated;

-- Grants may now also be inserted while accepting a valid invite of that guardian (flag set only inside accept).
create or replace function app_private.access_grants_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := app_private.current_person_id(); inv uuid := nullif(current_setting('familyos.share_invite', true), '')::uuid;
begin
  if tg_op = 'INSERT' then
    if not app_private.is_verified_guardian(new.subject_person_id, new.granted_by) then
      raise exception 'Grants can only be issued by a verified guardian of the child' using errcode = '42501';
    end if;
    if auth.uid() is not null and new.granted_by is distinct from actor and not exists (
      select 1 from app_private.child_share_invites i
      where i.id = inv and i.created_by = new.granted_by and i.child_person_id = new.subject_person_id
        and i.used_by = actor and new.grantee_person_id = actor
    ) then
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

create or replace function public.create_child_share(p_child uuid, p_scopes text[], p_write boolean, p_until date default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); secret text := app_private.new_secret(); sc public.access_scope[];
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_scopes is null or cardinality(p_scopes) = 0 or not (p_scopes <@ array['school', 'tasks', 'exams', 'projects', 'schedule']) then
    raise exception 'Unknown area' using errcode = '22023';
  end if;
  if p_until is not null and (p_until < current_date or p_until > current_date + 730) then raise exception 'Date out of range' using errcode = '22023'; end if;
  if (select count(*) from app_private.child_share_invites where child_person_id = p_child and used_at is null and expires_at > now()) >= 5 then
    raise exception 'Too many open invites' using errcode = '54000';
  end if;
  sc := (select array_agg(distinct s::public.access_scope) from unnest(p_scopes || array['school']) s);   -- school: lets them see the name
  insert into app_private.child_share_invites(child_person_id, token_hash, scopes, capability, grant_until, created_by, expires_at)
    values (p_child, app_private.sha256(secret), sc, case when p_write then 'write' else 'read' end::public.access_capability,
            case when p_until is null then null else ((p_until + 1)::timestamp at time zone 'Europe/Berlin') end, me, now() + interval '7 days');
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id, metadata)
    values (me, 'child_share.invited', 'person', p_child, jsonb_build_object('scopes', sc, 'write', p_write, 'until', p_until));
  return secret;
end;
$$;

-- Accept with the own account; a fresh account gets a person (no family).
create or replace function public.accept_child_share(p_token text, p_my_name text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.current_person_id(); inv app_private.child_share_invites; s public.access_scope;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into inv from app_private.child_share_invites where token_hash = app_private.sha256(coalesce(p_token, '')) for update;
  if inv.id is null or inv.used_at is not null or inv.expires_at <= now() then raise exception 'Invite is not valid' using errcode = '22023'; end if;
  if me is null then
    insert into public.persons(display_name) values (app_private.clean_name(p_my_name)) returning id into me;
    insert into public.users(auth_user_id, person_id) values (auth.uid(), me);
  end if;
  if me = inv.child_person_id or app_private.is_verified_guardian(inv.child_person_id, me) then
    raise exception 'Already has access' using errcode = '22023';
  end if;
  update app_private.child_share_invites set used_at = now(), used_by = me where id = inv.id;
  perform set_config('familyos.share_invite', inv.id::text, true);
  foreach s in array inv.scopes loop
    insert into public.access_grants(subject_person_id, grantee_person_id, scope, capability, expires_at, granted_by)
      values (inv.child_person_id, me, s, inv.capability, inv.grant_until, inv.created_by);
  end loop;
  perform set_config('familyos.share_invite', '', true);
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, 'child_share.accepted', 'person', inv.child_person_id);
  return inv.child_person_id;
end;
$$;

-- For the guardian: who has access to my child?
create or replace function public.child_shares(p_child uuid)
returns table (grantee_person_id uuid, grantee_name text, scopes text[], can_write boolean, until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_verified_guardian(p_child, app_private.require_person()) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return query select g.grantee_person_id, p.display_name, array_agg(g.scope::text order by g.scope::text), bool_or(g.capability = 'write'), max(g.expires_at)
    from public.access_grants g join public.persons p on p.id = g.grantee_person_id
    where g.subject_person_id = p_child and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    group by g.grantee_person_id, p.display_name order by p.display_name;
end;
$$;

create or replace function public.revoke_child_share(p_child uuid, p_grantee uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); n integer;
begin
  if not app_private.is_verified_guardian(p_child, me) then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.access_grants set revoked_at = now() where subject_person_id = p_child and grantee_person_id = p_grantee and revoked_at is null;
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id, metadata)
    values (me, 'child_share.revoked', 'person', p_child, jsonb_build_object('grantee', p_grantee));
  return n;
end;
$$;

-- For the accompanying adult: children shared with me.
create or replace function public.my_shared_children()
returns table (child_person_id uuid, child_name text, scopes text[], can_write boolean, until timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.subject_person_id, p.display_name, array_agg(g.scope::text order by g.scope::text), bool_or(g.capability = 'write'), max(g.expires_at)
  from public.access_grants g join public.persons p on p.id = g.subject_person_id
  where g.grantee_person_id = app_private.current_person_id() and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
  group by g.subject_person_id, p.display_name order by p.display_name;
$$;

-- Accompanying adults with "write" may tick tasks off (and on) – nothing else.
create or replace function public.set_task_done(p_task uuid, p_done boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); t public.tasks;
begin
  select * into t from public.tasks where id = p_task;
  if t.id is null or (t.child_person_id is distinct from me and not app_private.is_verified_guardian(t.child_person_id, me)
      and not app_private.can_access_child(t.child_person_id, 'tasks'::public.access_scope, 'write'::public.access_capability)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if t.status = 'cancelled' then raise exception 'Task is cancelled' using errcode = '22023'; end if;
  update public.tasks set status = case when p_done then 'done'::public.task_status else 'open'::public.task_status end, updated_at = now() where id = p_task;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_done then 'task.done' else 'task.reopened' end, 'task', p_task);
end;
$$;

do $$ declare f text; begin
  foreach f in array array['public.create_child_share(uuid, text[], boolean, date)', 'public.accept_child_share(text, text)',
    'public.child_shares(uuid)', 'public.revoke_child_share(uuid, uuid)', 'public.my_shared_children()'] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
