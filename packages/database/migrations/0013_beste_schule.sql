-- 0013_beste_schule.sql — Read-only connection to beste.schule (ADR-0011).
-- A parent connects their beste.schule account for one child. Only journal notes of type "Hausaufgabe" become tasks
-- for that child, "Klassenarbeit" becomes an all-day family event. No grades, no lesson content, no contact data.
-- Tokens (OAuth, PKCE, no client secret) live in Vault; every import is idempotent via external_resource_mappings.
-- Rollback: packages/database/rollback/0013_beste_schule.down.sql

alter table public.integration_connections add column child_person_id uuid references public.persons(id) on delete cascade;
alter table public.tasks add column subject text check (subject is null or char_length(subject) <= 60);
alter table public.calendar_events add column subject text check (subject is null or char_length(subject) <= 60);

-- Creates or refreshes the connection (parent, beste account, child) and stores the token bundle in Vault.
create or replace function public.srv_save_beste_connection(p_person uuid, p_child uuid, p_account text, p_tokens jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; secret uuid;
begin
  if not app_private.is_verified_guardian(p_child, p_person) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(p_tokens->>'access_token', '') = '' or coalesce(p_account, '') = '' then raise exception 'missing token' using errcode = '22023'; end if;
  select * into con from public.integration_connections
    where owner_person_id = p_person and provider = 'beste_schule' and child_person_id = p_child and revoked_at is null for update;
  if con.id is null then
    secret := vault.create_secret(p_tokens::text, null, 'familyOS beste.schule tokens');
    insert into public.integration_connections(owner_person_id, provider, external_account_ref, status, encrypted_token_reference, child_person_id)
      values (p_person, 'beste_schule', left(p_account, 200), 'connected', secret::text, p_child) returning * into con;
  else
    perform vault.update_secret(con.encrypted_token_reference::uuid, p_tokens::text);
    update public.integration_connections set external_account_ref = left(p_account, 200), status = 'connected', last_error = null, updated_at = now() where id = con.id;
  end if;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (p_person, 'integration.connected', 'integration_connection', con.id);
  return con.id;
end;
$$;

-- Token rotation after a refresh (server only).
create or replace function public.srv_update_beste_tokens(p_connection uuid, p_tokens jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections;
begin
  select * into con from public.integration_connections where id = p_connection and provider = 'beste_schule' and revoked_at is null;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  perform vault.update_secret(con.encrypted_token_reference::uuid, p_tokens::text);
end;
$$;

-- Active beste.schule connections, optionally of one person (null = all, for the daily job). Server use only.
create or replace function public.srv_beste_connections(p_person uuid default null)
returns table (connection_id uuid, owner_person_id uuid, child_person_id uuid, child_name text, account text, tokens jsonb, last_synced_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.owner_person_id, c.child_person_id, p.display_name, c.external_account_ref, s.decrypted_secret::jsonb, c.last_synced_at
  from public.integration_connections c
  join public.persons p on p.id = c.child_person_id
  join vault.decrypted_secrets s on s.id = c.encrypted_token_reference::uuid
  where c.provider = 'beste_schule' and c.revoked_at is null and (p_person is null or c.owner_person_id = p_person);
$$;

-- Applies one import window. p_items: [{external_id, kind: 'homework'|'exam', version, title, subject, date}]
-- homework → task for the child (due_on = date), exam → all-day family event. Items that vanished from the window
-- are removed unless the child already ticked them off. Returns the number of items applied.
create or replace function public.srv_apply_beste_items(p_connection uuid, p_from date, p_to date, p_items jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections; e jsonb; mapped uuid; n integer := 0; seen text[] := '{}'; kind text;
begin
  select * into con from public.integration_connections where id = p_connection and provider = 'beste_schule' and revoked_at is null for update;
  if con.id is null then raise exception 'unknown connection' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'invalid items' using errcode = '22023'; end if;
  for e in select * from jsonb_array_elements(p_items) loop
    kind := e->>'kind';
    if kind not in ('homework', 'exam') or (e->>'date') is null then continue; end if;
    seen := seen || (e->>'external_id');
    select internal_id into mapped from public.external_resource_mappings
      where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
    if kind = 'homework' then
      if mapped is null then
        insert into public.tasks(child_person_id, title, due_on, provenance, subject)
          values (con.child_person_id, app_private.clean_title(left(e->>'title', 200)), (e->>'date')::date, 'beste_schule', left(e->>'subject', 60))
          returning id into mapped;
        insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
          values (con.id, kind, e->>'external_id', mapped, e->>'version');
      else
        update public.tasks set title = app_private.clean_title(left(e->>'title', 200)), due_on = (e->>'date')::date, subject = left(e->>'subject', 60), updated_at = now()
          where id = mapped and status <> 'done';
        update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
          where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
      end if;
    else
      if mapped is null then
        insert into public.calendar_events(owner_person_id, title, all_day, event_date, visibility, source, subject)
          values (con.child_person_id, app_private.clean_title(left(e->>'title', 200)), true, (e->>'date')::date, 'family', 'beste_schule', left(e->>'subject', 60))
          returning id into mapped;
        insert into public.external_resource_mappings(connection_id, resource_kind, external_id, internal_id, external_version)
          values (con.id, kind, e->>'external_id', mapped, e->>'version');
      else
        update public.calendar_events set title = app_private.clean_title(left(e->>'title', 200)), event_date = (e->>'date')::date, subject = left(e->>'subject', 60)
          where id = mapped;
        update public.external_resource_mappings set external_version = e->>'version', last_seen_at = now()
          where connection_id = con.id and resource_kind = kind and external_id = e->>'external_id';
      end if;
    end if;
    n := n + 1;
  end loop;
  -- Vanished in this window: drop open tasks and events (done tasks stay as a record).
  delete from public.tasks t using public.external_resource_mappings m
    where m.connection_id = con.id and m.resource_kind = 'homework' and m.internal_id = t.id and not (m.external_id = any(seen))
      and t.status <> 'done' and t.due_on between p_from and p_to;
  delete from public.calendar_events ev using public.external_resource_mappings m
    where m.connection_id = con.id and m.resource_kind = 'exam' and m.internal_id = ev.id and not (m.external_id = any(seen))
      and ev.event_date between p_from and p_to;
  delete from public.external_resource_mappings m where m.connection_id = con.id and m.resource_kind in ('homework', 'exam')
    and not exists (select 1 from public.tasks t where t.id = m.internal_id) and not exists (select 1 from public.calendar_events ev where ev.id = m.internal_id);
  update public.integration_connections set last_synced_at = now(), last_error = null, status = 'connected', updated_at = now() where id = con.id;
  return n;
end;
$$;

-- Parent disconnects: tokens are deleted; imported open homework and exams are removed, ticked-off tasks stay.
create or replace function public.srv_disconnect_beste(p_person uuid, p_connection uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare con public.integration_connections;
begin
  select * into con from public.integration_connections where id = p_connection and owner_person_id = p_person and provider = 'beste_schule' and revoked_at is null for update;
  if con.id is null then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.tasks where status <> 'done' and id in (select internal_id from public.external_resource_mappings where connection_id = con.id and resource_kind = 'homework');
  delete from public.calendar_events where id in (select internal_id from public.external_resource_mappings where connection_id = con.id and resource_kind = 'exam');
  delete from public.external_resource_mappings where connection_id = con.id;
  delete from vault.secrets where id = con.encrypted_token_reference::uuid;
  update public.integration_connections set revoked_at = now(), status = 'disabled', encrypted_token_reference = null, updated_at = now() where id = con.id;
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id) values (p_person, 'integration.disconnected', 'integration_connection', con.id);
end;
$$;

grant select (child_person_id) on public.integration_connections to authenticated;

do $$ declare f text; begin
  foreach f in array array['public.srv_save_beste_connection(uuid, uuid, text, jsonb)', 'public.srv_update_beste_tokens(uuid, jsonb)',
    'public.srv_beste_connections(uuid)', 'public.srv_apply_beste_items(uuid, date, date, jsonb)', 'public.srv_disconnect_beste(uuid, uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
