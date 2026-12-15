-- Rollback of 0009_google_family_share.sql: all imported Google events become private again,
-- srv_apply_google_events returns to its 0005 version.
update public.calendar_events set visibility = 'private' where source = 'google_calendar';
drop function if exists public.set_calendar_family_visible(uuid, text, boolean);
drop function if exists public.srv_save_google_calendars(uuid, jsonb);
drop table if exists public.connection_calendars;

-- Replaces the imported events of one connection inside [p_from, p_to) with p_events (idempotent).
-- p_events: [{external_id, version, title, location, all_day, event_date, starts_at, ends_at}]
create or replace function public.srv_apply_google_events(p_connection uuid, p_from timestamptz, p_to timestamptz, p_events jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; e jsonb; mapped uuid; n integer := 0; seen text[] := '{}';
begin
  select * into con from public.integration_connections where id = p_connection and revoked_at is null for update;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 2000 then raise exception 'invalid events' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    seen := seen || (e->>'external_id');
    select internal_id into mapped from public.external_resource_mappings
      where connection_id = con.id and resource_kind = 'calendar_event' and external_id = e->>'external_id';
    if mapped is null then
      insert into public.calendar_events(owner_person_id, title, location, all_day, event_date, starts_at, ends_at, visibility, source)
        values (con.owner_person_id, left(e->>'title', 500), left(nullif(e->>'location', ''), 500), (e->>'all_day')::boolean,
                (e->>'event_date')::date, (e->>'starts_at')::timestamptz, (e->>'ends_at')::timestamptz, 'private', 'google_calendar')
        returning id into mapped;
      insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
        values (con.id, 'calendar_event', e->>'external_id', mapped, e->>'version');
    else
      update public.calendar_events set title = left(e->>'title', 500), location = left(nullif(e->>'location', ''), 500),
        all_day = (e->>'all_day')::boolean, event_date = (e->>'event_date')::date,
        starts_at = (e->>'starts_at')::timestamptz, ends_at = (e->>'ends_at')::timestamptz
        where id = mapped;
      update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
        where connection_id = con.id and resource_kind = 'calendar_event' and external_id = e->>'external_id';
    end if;
    n := n + 1;
  end loop;
  -- Events of this connection in the window that Google no longer returns were deleted or moved out.
  with gone as (
    delete from public.external_resource_mappings m
    using public.calendar_events ev
    where m.connection_id = con.id and m.resource_kind = 'calendar_event' and m.internal_id = ev.id
      and not (m.external_id = any(seen))
      and coalesce(ev.starts_at, ev.event_date::timestamptz) >= p_from and coalesce(ev.starts_at, ev.event_date::timestamptz) < p_to
    returning m.internal_id
  )
  delete from public.calendar_events where id in (select internal_id from gone);
  insert into public.sync_runs(connection_id, outcome, ended_at) values (con.id, 'ok', now());
  update public.integration_connections set last_synced_at = now(), last_error = null, status = 'connected', updated_at = now() where id = con.id;
  return n;
end;
$$;

revoke all on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) to service_role;
