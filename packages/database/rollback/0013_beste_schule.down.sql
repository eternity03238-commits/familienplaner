-- Rollback of 0013_beste_schule.sql. Imported items stay as ordinary tasks/events; tokens are removed.
delete from vault.secrets where id in (select encrypted_token_reference::uuid from public.integration_connections where provider = 'beste_schule' and encrypted_token_reference is not null);
update public.integration_connections set revoked_at = coalesce(revoked_at, now()), encrypted_token_reference = null, status = 'disabled' where provider = 'beste_schule';
drop function if exists public.srv_disconnect_beste(uuid, uuid);
drop function if exists public.srv_apply_beste_items(uuid, date, date, jsonb);
drop function if exists public.srv_beste_connections(uuid);
drop function if exists public.srv_update_beste_tokens(uuid, jsonb);
drop function if exists public.srv_save_beste_connection(uuid, uuid, text, jsonb);
revoke select (child_person_id) on public.integration_connections from authenticated;
alter table public.calendar_events drop column if exists subject;
alter table public.tasks drop column if exists subject;
alter table public.integration_connections drop column if exists child_person_id;
