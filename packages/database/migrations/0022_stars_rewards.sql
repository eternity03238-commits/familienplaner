-- 0022_stars_rewards.sql — Familien-Takt, Stufe 1: Sterne und Wunschziele (docs/sprint2/GAMIFICATION.md, ADR-0018).
-- * star_ledger: append-only; the server awards stars when a child's task is ticked off (trigger), once per task and
--   reason: task 1, learning-plan/project step +1, done before its day +1. Re-opening the task takes those stars back.
--   Children can never write stars themselves.
-- * reward_goals: parents set goals for one child or the whole family (stars or Takt-Tage); children propose wishes.
--   A goal counts what was earned SINCE it started – redeeming spends nothing (nothing is ever taken away).
-- * Siblings never see each other's stars or goals; accompanying adults (0017) see none of it.
-- Rollback: packages/database/rollback/0022_stars_rewards.down.sql

create or replace function app_private.adult_family(p_person uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_memberships where person_id = p_person and role in ('adult', 'guardian') order by family_id limit 1;
$$;
create or replace function app_private.child_family(p_person uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_memberships where person_id = p_person and role = 'child' order by family_id limit 1;
$$;
revoke all on function app_private.adult_family(uuid) from public, anon, authenticated;
revoke all on function app_private.child_family(uuid) from public, anon, authenticated;

create table public.star_ledger (
  id uuid primary key default gen_random_uuid(),
  child_person_id uuid not null references public.persons(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  reason text not null check (reason in ('task', 'step', 'early')),
  delta smallint not null check (delta between 1 and 5),
  created_at timestamptz not null default now(),
  unique (task_id, reason)
);
create index star_ledger_child_idx on public.star_ledger(child_person_id, created_at);
alter table public.star_ledger enable row level security;
alter table public.star_ledger force row level security;
create policy star_ledger_read on public.star_ledger for select to authenticated
  using (child_person_id = app_private.current_person_id() or app_private.is_my_child(child_person_id));
revoke all on public.star_ledger from public, anon, authenticated;
grant select on public.star_ledger to authenticated;

create or replace function app_private.award_stars() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status is distinct from 'done'
     and exists (select 1 from public.family_memberships m where m.person_id = new.child_person_id and m.role = 'child') then
    insert into public.star_ledger(child_person_id, task_id, reason, delta) values (new.child_person_id, new.id, 'task', 1) on conflict do nothing;
    if new.provenance in ('learning_plan', 'project_step') then
      insert into public.star_ledger(child_person_id, task_id, reason, delta) values (new.child_person_id, new.id, 'step', 1) on conflict do nothing;
    end if;
    if new.due_on is not null and new.due_on > (now() at time zone 'Europe/Berlin')::date then
      insert into public.star_ledger(child_person_id, task_id, reason, delta) values (new.child_person_id, new.id, 'early', 1) on conflict do nothing;
    end if;
  elsif old.status = 'done' and new.status is distinct from 'done' then
    delete from public.star_ledger where task_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function app_private.award_stars() from public, anon, authenticated;
create trigger tasks_award_stars after update of status on public.tasks for each row execute function app_private.award_stars();

create table public.reward_goals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_person_id uuid references public.persons(id) on delete cascade,      -- null = goal for the whole family
  title text not null check (char_length(title) between 1 and 80),
  kind text not null default 'stars' check (kind in ('stars', 'takt_days')),
  target integer check (target between 1 and 1000),
  status text not null default 'active' check (status in ('proposed', 'active', 'redeem_requested', 'redeemed', 'declined', 'archived')),
  proposed_by uuid references public.persons(id) on delete set null,
  created_by uuid references public.persons(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  redeemed_at timestamptz
);
alter table public.reward_goals enable row level security;
alter table public.reward_goals force row level security;
create policy reward_goals_read on public.reward_goals for select to authenticated using (
  app_private.adult_family(app_private.current_person_id()) = family_id
  or (app_private.child_family(app_private.current_person_id()) = family_id
      and (child_person_id is null or child_person_id = app_private.current_person_id())));
revoke all on public.reward_goals from public, anon, authenticated;
grant select on public.reward_goals to authenticated;

-- Takt-Tage of a family since a moment: days on which the children had something due and nothing stayed open.
create or replace function app_private.takt_days_since(p_family uuid, p_since timestamptz) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from (
    select t.due_on from public.tasks t
    join public.family_memberships m on m.person_id = t.child_person_id and m.role = 'child' and m.family_id = p_family
    where t.due_on >= (p_since at time zone 'Europe/Berlin')::date and t.due_on <= (now() at time zone 'Europe/Berlin')::date
      and t.status <> 'cancelled'
    group by t.due_on having bool_and(t.status = 'done')) d;
$$;
revoke all on function app_private.takt_days_since(uuid, timestamptz) from public, anon, authenticated;

create or replace function app_private.goal_progress(g public.reward_goals) returns integer
language sql stable security definer set search_path = '' as $$
  select case when g.started_at is null then 0
    when g.kind = 'takt_days' then app_private.takt_days_since(g.family_id, g.started_at)
    else coalesce((select sum(l.delta)::int from public.star_ledger l
      join public.family_memberships m on m.person_id = l.child_person_id and m.role = 'child' and m.family_id = g.family_id
      where l.created_at >= g.started_at and (g.child_person_id is null or l.child_person_id = g.child_person_id)), 0) end;
$$;
revoke all on function app_private.goal_progress(public.reward_goals) from public, anon, authenticated;

-- Visible goals with progress (same visibility as the table policy).
create or replace function public.my_reward_goals()
returns table (id uuid, child_person_id uuid, title text, kind text, target integer, status text, progress integer, proposed boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, g.child_person_id, g.title, g.kind, g.target, g.status, app_private.goal_progress(g), g.proposed_by is not null, g.created_at
  from public.reward_goals g
  where g.status <> 'archived' and (
    app_private.adult_family(app_private.current_person_id()) = g.family_id
    or (app_private.child_family(app_private.current_person_id()) = g.family_id
        and (g.child_person_id is null or g.child_person_id = app_private.current_person_id())))
  order by g.status = 'redeem_requested' desc, g.status = 'proposed' desc, g.created_at desc;
$$;

-- Stars of one child: total and this week (child itself or its verified guardians).
create or replace function public.star_summary(p_child uuid) returns table (total integer, week integer, today integer)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  if not (p_child = me or app_private.is_verified_guardian(p_child, me)) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return query select coalesce(sum(delta), 0)::int,
    coalesce(sum(delta) filter (where created_at >= date_trunc('week', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'), 0)::int,
    coalesce(sum(delta) filter (where (created_at at time zone 'Europe/Berlin')::date = (now() at time zone 'Europe/Berlin')::date), 0)::int
  from public.star_ledger where child_person_id = p_child;
end;
$$;

create or replace function public.create_reward_goal(p_child uuid, p_title text, p_kind text, p_target integer) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); fam uuid := app_private.adult_family(me); id uuid;
begin
  if fam is null then raise exception 'Only parents set goals' using errcode = '42501'; end if;
  if p_child is not null and not (app_private.is_verified_guardian(p_child, me) and app_private.child_family(p_child) = fam) then
    raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_kind not in ('stars', 'takt_days') or p_target is null or p_target not between 1 and 1000 then raise exception 'Invalid goal' using errcode = '22023'; end if;
  if (select count(*) from public.reward_goals where family_id = fam and status in ('active', 'redeem_requested')) >= 20 then
    raise exception 'Too many goals' using errcode = '54000'; end if;
  insert into public.reward_goals(family_id, child_person_id, title, kind, target, status, created_by, started_at)
    values (fam, p_child, app_private.clean_title(left(p_title, 80)), p_kind, p_target, 'active', me, now()) returning reward_goals.id into id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'reward.created', 'reward_goal', id);
  return id;
end;
$$;

create or replace function public.propose_reward(p_title text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); fam uuid := app_private.child_family(me); id uuid;
begin
  if fam is null then raise exception 'Only children propose wishes' using errcode = '42501'; end if;
  if (select count(*) from public.reward_goals where proposed_by = me and status = 'proposed') >= 5 then
    raise exception 'Too many open wishes' using errcode = '54000'; end if;
  insert into public.reward_goals(family_id, child_person_id, title, kind, target, status, proposed_by)
    values (fam, me, app_private.clean_title(left(p_title, 80)), 'stars', null, 'proposed', me) returning reward_goals.id into id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'reward.proposed', 'reward_goal', id);
  return id;
end;
$$;

create or replace function public.decide_reward(p_goal uuid, p_accept boolean, p_kind text default 'stars', p_target integer default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); g public.reward_goals;
begin
  select * into g from public.reward_goals where id = p_goal for update;
  if g.id is null or app_private.adult_family(me) is distinct from g.family_id then raise exception 'Forbidden' using errcode = '42501'; end if;
  if g.status <> 'proposed' then raise exception 'Not a wish' using errcode = '22023'; end if;
  if p_accept then
    if p_kind not in ('stars', 'takt_days') or p_target is null or p_target not between 1 and 1000 then raise exception 'Invalid goal' using errcode = '22023'; end if;
    update public.reward_goals set status = 'active', kind = p_kind, target = p_target, created_by = me, started_at = now() where id = g.id;
  else
    update public.reward_goals set status = 'declined', created_by = me where id = g.id;
  end if;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, case when p_accept then 'reward.accepted' else 'reward.declined' end, 'reward_goal', g.id);
end;
$$;

create or replace function public.redeem_reward(p_goal uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); g public.reward_goals;
begin
  select * into g from public.reward_goals where id = p_goal for update;
  if g.id is null or app_private.child_family(me) is distinct from g.family_id or (g.child_person_id is not null and g.child_person_id <> me) then
    raise exception 'Forbidden' using errcode = '42501'; end if;
  if g.status <> 'active' or app_private.goal_progress(g) < g.target then raise exception 'Goal not reached yet' using errcode = '22023'; end if;
  update public.reward_goals set status = 'redeem_requested' where id = g.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'reward.redeem_requested', 'reward_goal', g.id);
end;
$$;

-- Parents: mark as redeemed (done) or archive a goal.
create or replace function public.close_reward(p_goal uuid, p_redeemed boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); g public.reward_goals;
begin
  select * into g from public.reward_goals where id = p_goal for update;
  if g.id is null or app_private.adult_family(me) is distinct from g.family_id then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.reward_goals set status = case when p_redeemed then 'redeemed' else 'archived' end,
    redeemed_at = case when p_redeemed then now() end where id = g.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, case when p_redeemed then 'reward.redeemed' else 'reward.archived' end, 'reward_goal', g.id);
end;
$$;

do $$ declare f text; begin
  foreach f in array array['public.my_reward_goals()', 'public.star_summary(uuid)', 'public.create_reward_goal(uuid, text, text, integer)',
    'public.propose_reward(text)', 'public.decide_reward(uuid, boolean, text, integer)', 'public.redeem_reward(uuid)', 'public.close_reward(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
