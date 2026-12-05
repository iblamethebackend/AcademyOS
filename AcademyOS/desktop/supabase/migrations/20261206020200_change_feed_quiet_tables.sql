-- The change feed must only announce real changes. These tables are written when someone *reads* a register
-- (access audit trails), so announcing them made open dashboards refetch in a loop. Detach the feed triggers.
begin;
do $$
declare item text;
begin
 foreach item in array array['academyos_student_register_events'] loop
  if to_regclass('public.'||item) is not null then
   execute format('drop trigger if exists academyos_change_feed_insert on public.%I',item);
   execute format('drop trigger if exists academyos_change_feed_update on public.%I',item);
   execute format('drop trigger if exists academyos_change_feed_delete on public.%I',item);
  end if;
 end loop;
end $$;
delete from public.academyos_workspace_events where source='academyos_student_register_events';
commit;
