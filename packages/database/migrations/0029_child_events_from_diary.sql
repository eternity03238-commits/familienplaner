-- 0029_child_events_from_diary.sql (6.12.2026) — Einträge aus dem Hausaufgabenheft als Termin (z. B. Wandertag,
-- Elternabend, Schulfest). Children may still not use add_event; this narrow function only lets a child put an all-day
-- entry into its OWN calendar (guardians see it as for every child event). Full text in topic.
-- Rollback: packages/database/rollback/0029_child_events_from_diary.down.sql

create or replace function public.add_event_by_child(p_title text, p_date date, p_details text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); ev uuid; t text := app_private.clean_title(p_title); d text := app_private.clean_topic(p_details);
begin
  if not exists (select 1 from public.family_memberships where person_id = me and role = 'child') then
    raise exception 'Only children use this; parents use add_event' using errcode = '42501';
  end if;
  if p_date is null or p_date < current_date - 1 or p_date > current_date + 366 then
    raise exception 'Date out of range' using errcode = '22023';
  end if;
  -- Same entry for the same day again (a second photo): keep one, with the longer text.
  select id into ev from public.calendar_events
    where owner_person_id = me and all_day and event_date = p_date and lower(title) = lower(t) limit 1;
  if ev is not null then
    update public.calendar_events set topic = app_private.merge_topic(topic, d) where id = ev and d is not null;
    return ev;
  end if;
  if (select count(*) from public.audit_events where actor_person_id = me and action = 'event.added_by_child'
      and occurred_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many new entries today' using errcode = '54000';
  end if;
  insert into public.calendar_events(owner_person_id, title, all_day, event_date, visibility, source, topic)
    values (me, t, true, p_date, 'private', 'manual', d) returning id into ev;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (me, 'event.added_by_child', 'calendar_event', ev);
  return ev;
end;
$$;
revoke all on function public.add_event_by_child(text, date, text) from public, anon, service_role;
grant execute on function public.add_event_by_child(text, date, text) to authenticated;
