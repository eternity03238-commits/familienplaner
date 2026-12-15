-- 0030_learning_journeys.sql (6.12.2026) — Lernwege aus dem Lerncoach serverseitig sichern (docs/learning-coach/IMPLEMENTATION.md).
-- * The browser stays primary and works offline (localStorage); it pushes a compact snapshot here when online.
-- * Only the child writes its own journeys, and only for its own tasks. Writes are idempotent and order-safe:
--   a snapshot older than the stored one is ignored, a finished or cancelled journey stays finished.
-- * Verified guardians read the outline only: method, state, confirmed steps, skipped steps, checked results,
--   the help request and active minutes. The child's self-assessment lives in a separate table that only the
--   child can read back (learning_reflections). There is no free text anywhere.
-- * No table grants: everything goes through the three functions below (RLS forced, no policies).
-- Rollback: packages/database/rollback/0030_learning_journeys.down.sql

create table public.learning_journeys (
  id uuid primary key default gen_random_uuid(),
  child_person_id uuid not null references public.persons(id) on delete cascade,
  task_id uuid not null unique references public.tasks(id) on delete cascade,
  method_id text not null check (method_id ~ '^[a-z0-9-]{1,40}$'),
  state text not null check (state in ('proposed', 'accepted', 'in_progress', 'paused', 'completed', 'cancelled')),
  steps_total smallint not null check (steps_total between 0 and 20),
  steps_done smallint not null check (steps_done >= 0),
  steps_skipped smallint not null check (steps_skipped >= 0),
  checked_correct smallint not null default 0 check (checked_correct >= 0),
  checked_total smallint not null default 0 check (checked_total between 0 and 500),
  asked_parent boolean not null default false,
  active_minutes integer not null default 0 check (active_minutes between 0 and 600),
  client_updated_at timestamptz not null,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (steps_done + steps_skipped <= steps_total),
  check (checked_correct <= checked_total),
  check ((state = 'completed') = (completed_at is not null))
);
create index learning_journeys_child_idx on public.learning_journeys(child_person_id, updated_at desc);

-- Self-assessment before/after: private to the child (never shown to parents, never treated as knowledge).
create table public.learning_reflections (
  journey_id uuid primary key references public.learning_journeys(id) on delete cascade,
  self_before text check (self_before in ('new', 'some', 'sure')),
  self_after text check (self_after in ('new', 'some', 'sure')),
  updated_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['learning_journeys', 'learning_reflections'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- Child: save a snapshot of one journey (upsert per task). Returns the journey id.
create or replace function public.save_learning_journey(
  p_task uuid, p_method text, p_state text, p_steps_total integer, p_steps_done integer, p_steps_skipped integer,
  p_checked_correct integer, p_checked_total integer, p_asked_parent boolean, p_active_minutes integer,
  p_self_before text, p_self_after text, p_client_at timestamptz
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := app_private.require_person();
  cur public.learning_journeys%rowtype;
  at timestamptz := least(coalesce(p_client_at, now()), now() + interval '5 minutes');
  jid uuid;
begin
  if not exists (select 1 from public.family_memberships where person_id = me and role = 'child') then
    raise exception 'Only children save learning journeys' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tasks where id = p_task and child_person_id = me) then
    raise exception 'Not your task' using errcode = '42501';
  end if;
  if p_self_before is not null and p_self_before not in ('new', 'some', 'sure')
     or p_self_after is not null and p_self_after not in ('new', 'some', 'sure') then
    raise exception 'Invalid self-check' using errcode = '22023';
  end if;

  select * into cur from public.learning_journeys where task_id = p_task for update;
  if found then
    -- Older snapshot (another device, a late retry) or a journey that is already over: keep what is stored.
    if cur.client_updated_at >= at or cur.state in ('completed', 'cancelled') then
      return cur.id;
    end if;
    update public.learning_journeys set
      method_id = p_method, state = p_state, steps_total = p_steps_total, steps_done = p_steps_done,
      steps_skipped = p_steps_skipped, checked_correct = p_checked_correct, checked_total = p_checked_total,
      asked_parent = cur.asked_parent or coalesce(p_asked_parent, false),
      active_minutes = least(greatest(coalesce(p_active_minutes, 0), 0), 600),
      client_updated_at = at,
      started_at = coalesce(cur.started_at, case when p_state in ('in_progress', 'paused', 'completed') then at end),
      completed_at = case when p_state = 'completed' then at end,
      updated_at = now()
    where id = cur.id returning id into jid;
  else
    insert into public.learning_journeys(child_person_id, task_id, method_id, state, steps_total, steps_done, steps_skipped,
      checked_correct, checked_total, asked_parent, active_minutes, client_updated_at, started_at, completed_at)
    values (me, p_task, p_method, p_state, p_steps_total, p_steps_done, p_steps_skipped,
      p_checked_correct, p_checked_total, coalesce(p_asked_parent, false), least(greatest(coalesce(p_active_minutes, 0), 0), 600), at,
      case when p_state in ('in_progress', 'paused', 'completed') then at end,
      case when p_state = 'completed' then at end)
    returning id into jid;
  end if;

  insert into public.learning_reflections(journey_id, self_before, self_after) values (jid, p_self_before, p_self_after)
    on conflict (journey_id) do update set
      self_before = coalesce(excluded.self_before, public.learning_reflections.self_before),
      self_after = coalesce(excluded.self_after, public.learning_reflections.self_after),
      updated_at = now();
  return jid;
end;
$$;
revoke all on function public.save_learning_journey(uuid, text, text, integer, integer, integer, integer, integer, boolean, integer, text, text, timestamptz) from public, anon, service_role;
grant execute on function public.save_learning_journey(uuid, text, text, integer, integer, integer, integer, integer, boolean, integer, text, text, timestamptz) to authenticated;

-- Child: its own journeys including the private self-assessment (to continue on another device).
create or replace function public.my_learning_journeys()
returns table (task_id uuid, method_id text, state text, steps_total smallint, steps_done smallint, steps_skipped smallint,
  checked_correct smallint, checked_total smallint, asked_parent boolean, active_minutes integer,
  self_before text, self_after text, client_updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.task_id, j.method_id, j.state, j.steps_total, j.steps_done, j.steps_skipped, j.checked_correct, j.checked_total,
         j.asked_parent, j.active_minutes, r.self_before, r.self_after, j.client_updated_at
  from public.learning_journeys j left join public.learning_reflections r on r.journey_id = j.id
  where j.child_person_id = app_private.current_person_id()
  order by j.updated_at desc limit 200;
$$;
revoke all on function public.my_learning_journeys() from public, anon, service_role;
grant execute on function public.my_learning_journeys() to authenticated;

-- Guardians: the outline of their children's journeys from the last 4 weeks (and unfinished ones). No self-assessment.
create or replace function public.learning_overview()
returns table (child_person_id uuid, task_id uuid, task_title text, due_on date, method_id text, state text,
  steps_total smallint, steps_done smallint, steps_skipped smallint, checked_correct smallint, checked_total smallint,
  asked_parent boolean, active_minutes integer, started_at timestamptz, completed_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.child_person_id, j.task_id, t.title, t.due_on, j.method_id, j.state, j.steps_total, j.steps_done, j.steps_skipped,
         j.checked_correct, j.checked_total, j.asked_parent, j.active_minutes, j.started_at, j.completed_at, j.updated_at
  from public.learning_journeys j join public.tasks t on t.id = j.task_id
  where app_private.is_my_child(j.child_person_id)
    and (j.updated_at > now() - interval '28 days' or j.state not in ('completed', 'cancelled'))
  order by j.updated_at desc limit 300;
$$;
revoke all on function public.learning_overview() from public, anon, service_role;
grant execute on function public.learning_overview() to authenticated;
