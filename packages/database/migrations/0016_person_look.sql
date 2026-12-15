-- 0016_person_look.sql — Each child picks its own look (colour) and world (hero scene) (Sprint 2, A4).
-- Display only, never a permission. Stored per person so it follows the child to every device.
-- Rollback: packages/database/rollback/0016_person_look.down.sql

alter table public.persons add column look text check (look in ('explorer', 'tech', 'forest', 'sunset'));
alter table public.persons add column world text check (world in ('observatory', 'volcano'));

create or replace function public.set_person_look(p_person uuid, p_look text, p_world text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := app_private.require_person();
begin
  if not (p_person = me or app_private.is_verified_guardian(p_person, me)) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_look not in ('explorer', 'tech', 'forest', 'sunset') or p_world not in ('observatory', 'volcano') then
    raise exception 'Unknown look' using errcode = '22023';
  end if;
  update public.persons set look = p_look, world = p_world where id = p_person;
end;
$$;
revoke all on function public.set_person_look(uuid, text, text) from public, anon, service_role;
grant execute on function public.set_person_look(uuid, text, text) to authenticated;
