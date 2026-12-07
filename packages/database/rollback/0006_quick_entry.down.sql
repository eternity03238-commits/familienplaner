-- Rollback of 0006_quick_entry.sql. Manually entered events/tasks stay; 'family' events become private again.
do $$ declare f text; begin
  foreach f in array array[
    'public.add_event(uuid, text, boolean, date, timestamptz, timestamptz, text, boolean)', 'public.delete_event(uuid)',
    'public.add_task(uuid, text, date)', 'public.set_task_done(uuid, boolean)', 'public.delete_task(uuid)',
    'app_private.clean_title(text)'
  ] loop
    execute format('drop function if exists %s', f);
  end loop;
end $$;
update public.calendar_events set visibility = 'private' where visibility = 'family';
drop policy if exists calendar_owner_read on public.calendar_events;
create policy calendar_owner_read on public.calendar_events for select to authenticated
  using (owner_person_id = app_private.current_person_id()
         or app_private.is_my_child(owner_person_id)
         or (visibility = 'shared_child' and app_private.can_access_child(owner_person_id, 'schedule'::public.access_scope, 'read'::public.access_capability)));
drop function if exists app_private.shares_family(uuid);
alter table public.calendar_events drop constraint if exists calendar_events_visibility_known;
