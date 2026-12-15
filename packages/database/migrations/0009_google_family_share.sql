-- 0009_google_family_share.sql — Per Google calendar the connecting parent decides whether the family sees it.
-- Default stays "only me" (ADR-0008). Sharing sets visibility = 'family' on that calendar's imported events;
-- reading is governed by the existing calendar_owner_read policy (0006). FamilyOS still never writes to Google.
-- Rollback: packages/database/rollback/0009_google_family_share.down.sql

create table public.connection_calendars (
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  external_calendar_id text not null check (char_length(external_calendar_id) between 1 and 300),
  name text not null default '' check (char_length(name) <= 200),
  is_primary boolean not null default false,
  share_with_family boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (connection_id, external_calendar_id)
);
alter table public.connection_calendars enable row level security;
alter table public.connection_calendars force row level security;
revoke all on table public.connection_calendars from anon, authenticated;
grant select on public.connection_calendars to authenticated;
create policy connection_calendars_owner_read on public.connection_calendars for select to authenticated
  using (exists (select 1 from public.integration_connections c
                 where c.id = connection_id and c.owner_person_id = app_private.current_person_id() and c.revoked_at is null));

-- Server-only: stores the calendar list seen during a sync (names for the UI); keeps the owner's share choice.
create or replace function public.srv_save_google_calendars(p_connection uuid, p_calendars jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c jsonb; ids text[] := '{}';
begin
  if not exists (select 1 from public.integration_connections where id = p_connection and revoked_at is null) then
    raise exception 'unknown connection' using errcode = '22023';
  end if;
  if jsonb_typeof(p_calendars) <> 'array' or jsonb_array_length(p_calendars) > 50 then raise exception 'invalid calendars' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(p_calendars) loop
    ids := ids || (c->>'id');
    insert into public.connection_calendars(connection_id, external_calendar_id, name, is_primary)
      values (p_connection, c->>'id', left(coalesce(c->>'name', ''), 200), coalesce((c->>'primary')::boolean, false))
      on conflict (connection_id, external_calendar_id) do update
        set name = excluded.name, is_primary = excluded.is_primary, updated_at = now();
  end loop;
  delete from public.connection_calendars where connection_id = p_connection and not (external_calendar_id = any(ids));
end;
$$;

-- Replaces the imported events of one connection inside [p_from, p_to) with p_events (idempotent).
-- p_events: [{external_id, calendar_id, version, title, location, all_day, event_date, starts_at, ends_at}]
create or replace function public.srv_apply_google_events(p_connection uuid, p_from timestamptz, p_to timestamptz, p_events jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; e jsonb; mapped uuid; n integer := 0; seen text[] := '{}'; vis text;
begin
  select * into con from public.integration_connections where id = p_connection and revoked_at is null for update;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 2000 then raise exception 'invalid events' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    seen := seen || (e->>'external_id');
    -- Visibility follows the owner's choice per Google calendar (default: only the owner sees it).
    vis := case when exists (select 1 from public.connection_calendars cc where cc.connection_id = con.id
                              and cc.external_calendar_id = e->>'calendar_id' and cc.share_with_family) then 'family' else 'private' end;
    select internal_id into mapped from public.external_resource_mappings
      where connection_id = con.id and resource_kind = 'calendar_event' and external_id = e->>'external_id';
    if mapped is null then
      insert into public.calendar_events(owner_person_id, title, location, all_day, event_date, starts_at, ends_at, visibility, source)
        values (con.owner_person_id, left(e->>'title', 500), left(nullif(e->>'location', ''), 500), (e->>'all_day')::boolean,
                (e->>'event_date')::date, (e->>'starts_at')::timestamptz, (e->>'ends_at')::timestamptz, vis, 'google_calendar')
        returning id into mapped;
      insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
        values (con.id, 'calendar_event', e->>'external_id', mapped, e->>'version');
    else
      update public.calendar_events set title = left(e->>'title', 500), location = left(nullif(e->>'location', ''), 500),
        all_day = (e->>'all_day')::boolean, event_date = (e->>'event_date')::date,
        starts_at = (e->>'starts_at')::timestamptz, ends_at = (e->>'ends_at')::timestamptz, visibility = vis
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

-- Owner switches one calendar between "only me" and "the family sees it"; existing imported events follow at once.
create or replace function public.set_calendar_family_visible(p_connection uuid, p_calendar text, p_visible boolean)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); n integer;
begin
  if p_visible is null then raise exception 'Missing choice' using errcode = '22023'; end if;
  update public.connection_calendars cc set share_with_family = p_visible, updated_at = now()
    from public.integration_connections c
    where cc.connection_id = p_connection and cc.external_calendar_id = p_calendar
      and c.id = cc.connection_id and c.owner_person_id = me and c.revoked_at is null;
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.calendar_events ev set visibility = case when p_visible then 'family' else 'private' end
    from public.external_resource_mappings m
    where m.connection_id = p_connection and m.resource_kind = 'calendar_event' and m.internal_id = ev.id
      and left(m.external_id, char_length(p_calendar) + 1) = p_calendar || ':';
  get diagnostics n = row_count;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, case when p_visible then 'calendar.shared_with_family' else 'calendar.made_private' end, 'integration_connection', p_connection);
  return n;
end;
$$;

revoke all on function public.srv_save_google_calendars(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.srv_save_google_calendars(uuid, jsonb) to service_role;
revoke all on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.srv_apply_google_events(uuid, timestamptz, timestamptz, jsonb) to service_role;
revoke all on function public.set_calendar_family_visible(uuid, text, boolean) from public, anon, service_role;
grant execute on function public.set_calendar_family_visible(uuid, text, boolean) to authenticated;
