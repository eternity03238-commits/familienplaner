-- Rollback of 0012_push.sql. Devices have to switch reminders on again after re-applying.
drop function if exists public.srv_daily_digest(date);
drop function if exists public.srv_claim_digest(date);
drop function if exists public.srv_push_result(text, boolean, boolean);
drop function if exists public.srv_push_targets(uuid);
drop function if exists public.request_notice(uuid);
drop function if exists public.push_self_test();
drop function if exists public.delete_push_subscription(text);
drop function if exists public.save_push_subscription(text, text, text);
drop table if exists app_private.push_digest_runs;
alter table public.tasks drop column if exists notified_at;
drop table if exists public.push_subscriptions;

create or replace function public.create_child_pairing_code(p_child uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person(); secret text := app_private.new_secret();
begin
  if not app_private.is_verified_guardian(p_child, me) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  -- Only the newest code of a child is valid.
  update public.child_pairing_codes set expires_at = now()
    where child_person_id = p_child and used_at is null and expires_at > now();
  insert into public.child_pairing_codes(child_person_id, code_hash, created_by, expires_at)
    values (p_child, app_private.sha256(secret), me, now() + interval '10 minutes');
  insert into public.audit_events(actor_person_id, action, resource_type, resource_id)
    values (me, 'child_device.code_created', 'person', p_child);
  return secret;
end;
$$;
revoke all on function public.create_child_pairing_code(uuid) from public, anon, service_role;
grant execute on function public.create_child_pairing_code(uuid) to authenticated;
drop function if exists app_private.new_pairing_code();
