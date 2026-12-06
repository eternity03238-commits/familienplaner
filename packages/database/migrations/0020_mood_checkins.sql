-- 0020_mood_checkins.sql — Gefühlsbarometer for children (Sprint 2).
-- Once a day a child may note a mood (1–5) and, if it wants, three short texts: what went well, what it wants to
-- do better, what it thinks. Guardians see the mood; the texts only when the child shares that day's entry.
-- Never sent to an AI provider or put into notifications. Children write only their own entries.
-- Rollback: packages/database/rollback/0020_mood_checkins.down.sql

create table public.mood_checkins (
  id uuid primary key default gen_random_uuid(),
  child_person_id uuid not null references public.persons(id) on delete cascade,
  day date not null,
  mood smallint not null check (mood between 1 and 5),
  went_well text check (char_length(went_well) <= 500),
  do_better text check (char_length(do_better) <= 500),
  thoughts text check (char_length(thoughts) <= 500),
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (child_person_id, day)
);
alter table public.mood_checkins enable row level security;
alter table public.mood_checkins force row level security;
-- Direct reads: the child itself only. Guardians use family_moods() (texts only when shared).
create policy mood_self_read on public.mood_checkins for select to authenticated using (child_person_id = app_private.current_person_id());
revoke all on public.mood_checkins from public, anon, authenticated;
grant select on public.mood_checkins to authenticated;

create or replace function public.save_mood(p_mood integer, p_went_well text, p_do_better text, p_thoughts text, p_shared boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); id uuid; today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if not exists (select 1 from public.family_memberships where person_id = me and role = 'child') then
    raise exception 'Only children keep a mood barometer' using errcode = '42501';
  end if;
  if p_mood is null or p_mood not between 1 and 5 then raise exception 'Mood 1–5' using errcode = '22023'; end if;
  insert into public.mood_checkins(child_person_id, day, mood, went_well, do_better, thoughts, shared)
    values (me, today, p_mood, nullif(left(trim(p_went_well), 500), ''), nullif(left(trim(p_do_better), 500), ''),
            nullif(left(trim(p_thoughts), 500), ''), coalesce(p_shared, false))
    on conflict (child_person_id, day) do update set mood = excluded.mood, went_well = excluded.went_well,
      do_better = excluded.do_better, thoughts = excluded.thoughts, shared = excluded.shared, updated_at = now()
    returning mood_checkins.id into id;
  return id;
end;
$$;

-- Guardians: moods of the last p_days days; texts only where the child shared them.
create or replace function public.family_moods(p_child uuid, p_days integer default 14)
returns table (day date, mood smallint, shared boolean, went_well text, do_better text, thoughts text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_verified_guardian(p_child, app_private.require_person()) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return query select m.day, m.mood, m.shared,
      case when m.shared then m.went_well end, case when m.shared then m.do_better end, case when m.shared then m.thoughts end
    from public.mood_checkins m
    where m.child_person_id = p_child and m.day > (now() at time zone 'Europe/Berlin')::date - least(greatest(p_days, 1), 60)
    order by m.day desc;
end;
$$;

revoke all on function public.save_mood(integer, text, text, text, boolean) from public, anon, service_role;
grant execute on function public.save_mood(integer, text, text, text, boolean) to authenticated;
revoke all on function public.family_moods(uuid, integer) from public, anon, service_role;
grant execute on function public.family_moods(uuid, integer) to authenticated;
