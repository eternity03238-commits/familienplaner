-- 0021_missed_tasks.sql — Tell guardians in the evening what a child did not get done today (Sprint 2 feedback).
-- srv_missed_tasks(day): one row per verified guardian × open task of their children due that day (routines,
-- homework, study and project steps). The server tick sends one notification per guardian at 20:30 Berlin,
-- at most once per day (srv_claim_missed). Children's own requests to parents are not included.
-- Missed routine copies simply stay as past, open entries; the app no longer carries them over to the next day.
-- Rollback: packages/database/rollback/0021_missed_tasks.down.sql

create table app_private.missed_runs (day date primary key, ran_at timestamptz not null default now());
revoke all on table app_private.missed_runs from public, anon, authenticated;

create or replace function public.srv_claim_missed(p_day date) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into app_private.missed_runs(day) values (p_day) on conflict do nothing;
  return found;
end;
$$;

create or replace function public.srv_missed_tasks(p_day date)
returns table (guardian_person_id uuid, child_person_id uuid, child_name text, title text, is_routine boolean)
language sql stable security definer set search_path = '' as $$
  select g.guardian_person_id, t.child_person_id, p.display_name, t.title,
         (t.series_id is not null and coalesce(t.kind, 'routine') = 'routine')
  from public.tasks t
  join public.family_memberships m on m.person_id = t.child_person_id and m.role = 'child'
  join public.child_guardianships g on g.child_person_id = t.child_person_id and g.verified_at is not null
  join public.persons p on p.id = t.child_person_id
  where t.due_on = p_day and t.status = 'open'
  order by g.guardian_person_id, p.display_name, t.title;
$$;

revoke all on function public.srv_claim_missed(date) from public, anon, authenticated;
grant execute on function public.srv_claim_missed(date) to service_role;
revoke all on function public.srv_missed_tasks(date) from public, anon, authenticated;
grant execute on function public.srv_missed_tasks(date) to service_role;
