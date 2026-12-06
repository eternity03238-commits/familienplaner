-- 0025_exam_topic_from_photo.sql — Hausaufgabenheft-Foto ergänzt Tests statt sie zu verdoppeln (6.12.2026).
-- A line like "Geo: Test lernen – Maßstab, Atlas" that belongs to a test already in the calendar (beste.schule) adds its
-- topic to that test; the open learning steps are re-planned around it (done steps stay).
-- Rollback: packages/database/rollback/0025_exam_topic_from_photo.down.sql

-- The child the test belongs to, or a verified guardian. Topics are merged ("A · B"), never shortened; ≤ 300 chars.
create or replace function public.add_exam_topic(p_event uuid, p_topic text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev public.calendar_events; t text := app_private.clean_topic(p_topic); merged text;
begin
  select * into ev from public.calendar_events where id = p_event;
  if ev.id is null or not (ev.owner_person_id = me or app_private.is_verified_guardian(ev.owner_person_id, me)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if not ev.all_day or ev.event_date is null or not exists (select 1 from public.tasks where plan_event_id = ev.id) then
    raise exception 'Not a test with a learning plan' using errcode = '22023';
  end if;
  if t is null then return 0; end if;
  merged := case when ev.topic is null then t
                 when position(lower(t) in lower(ev.topic)) > 0 then ev.topic
                 when position(lower(ev.topic) in lower(t)) > 0 then t
                 else left(ev.topic || ' · ' || t, 300) end;
  if merged is not distinct from ev.topic then return 0; end if;
  update public.calendar_events set topic = merged, plan_for = null where id = ev.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'exam.topic_added', 'calendar_event', ev.id);
  return app_private.ensure_learning_plan(ev.id);
end;
$$;
revoke all on function public.add_exam_topic(uuid, text) from public, anon, service_role;
grant execute on function public.add_exam_topic(uuid, text) to authenticated;
