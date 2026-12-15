-- 0007_child_device_server.sql — Pairing a child's device through the Vercel server (ADR-0007 point 3).
-- app_private is not exposed by the Supabase API, so the trusted server needs public srv_* wrappers.
-- Both are executable by service_role only; end users and anon cannot call them.
-- Rollback: packages/database/rollback/0007_child_device_server.down.sql

-- Is the pairing code valid right now? Returns the child's first name (for the greeting) or null.
-- Does not consume the code; used before the server creates the device account (no orphan accounts).
create or replace function public.srv_check_pairing_code(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select p.display_name from public.child_pairing_codes c
  join public.persons p on p.id = c.child_person_id
  where c.code_hash = app_private.sha256(coalesce(p_code, '')) and c.used_at is null and c.expires_at > now();
$$;

create or replace function public.srv_redeem_child_pairing(p_code text, p_device_auth_user uuid, p_label text)
returns table (child_person_id uuid, child_name text)
language plpgsql volatile security definer set search_path = '' as $$
declare child uuid;
begin
  child := app_private.redeem_child_pairing(p_code, p_device_auth_user, p_label);
  return query select p.id, p.display_name from public.persons p where p.id = child;
end;
$$;

do $$ declare f text; begin
  foreach f in array array['public.srv_check_pairing_code(text)', 'public.srv_redeem_child_pairing(text, uuid, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
