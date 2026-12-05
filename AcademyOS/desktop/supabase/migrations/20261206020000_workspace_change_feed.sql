-- Tenant-scoped change feed. Every write to a school's data tables records one small event per table per
-- statement (and per school), so open dashboards can refresh the panels that depend on it within seconds.
-- The feed only stores which table changed, never row data. It is read by the server
-- (GET /api/workspace/changes) after the caller's membership in that school has been verified.
begin;

create table if not exists public.academyos_workspace_events (
 id bigserial primary key,
 workspace_id uuid not null,
 source text not null,
 op text not null,
 at timestamptz not null default now()
);
create index if not exists academyos_workspace_events_workspace_idx on public.academyos_workspace_events(workspace_id,id);
create index if not exists academyos_workspace_events_at_idx on public.academyos_workspace_events(at);
alter table public.academyos_workspace_events enable row level security;
revoke all on public.academyos_workspace_events from public,anon,authenticated;
revoke all on sequence public.academyos_workspace_events_id_seq from public,anon,authenticated;
grant select on public.academyos_workspace_events to service_role;

-- Keeps 24 hours of events. Runs from the trigger on roughly one statement in fifty.
create or replace function public.academyos_workspace_events_prune()
returns void language sql security definer set search_path='' as $$
 delete from public.academyos_workspace_events where at < now() - interval '24 hours';
$$;
revoke all on function public.academyos_workspace_events_prune() from public,anon,authenticated;

-- Statement-level trigger. Each statement's rows are exposed as the transition table "changed_rows".
-- Without arguments the table has its own workspace_id. With arguments (parent table, parent key, child column)
-- the school is found through the parent row, for child tables that only reference their parent.
-- A failure here must never fail the school's write, so errors are swallowed.
create or replace function public.academyos_record_workspace_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin
  if tg_nargs = 0 then
   execute format(
    'insert into public.academyos_workspace_events(workspace_id,source,op)
     select distinct c.workspace_id,%L,%L from changed_rows c where c.workspace_id is not null',
    tg_table_name,lower(tg_op));
  else
   execute format(
    'insert into public.academyos_workspace_events(workspace_id,source,op)
     select distinct p.workspace_id,%L,%L from changed_rows c join public.%I p on p.%I = c.%I where p.workspace_id is not null',
    tg_table_name,lower(tg_op),tg_argv[0],tg_argv[1],tg_argv[2]);
  end if;
  if random() < 0.02 then perform public.academyos_workspace_events_prune(); end if;
 exception when others then
  raise warning 'academyos change feed skipped %: %', tg_table_name, sqlerrm;
 end;
 return null;
end $$;
revoke all on function public.academyos_record_workspace_change() from public,anon,authenticated;

-- Attaches the three statement triggers to a table. Future migrations can call this for new tables:
--   select public.academyos_attach_change_feed('academyos_new_table');
--   select public.academyos_attach_change_feed('academyos_child','academyos_parent','id','parent_id');
create or replace function public.academyos_attach_change_feed(p_table text,p_parent text default null,p_parent_key text default null,p_column text default null)
returns void language plpgsql security definer set search_path='' as $$
declare args text := case when p_parent is null then '' else format('%L,%L,%L',p_parent,p_parent_key,p_column) end;
begin
 execute format('drop trigger if exists academyos_change_feed_insert on public.%I',p_table);
 execute format('drop trigger if exists academyos_change_feed_update on public.%I',p_table);
 execute format('drop trigger if exists academyos_change_feed_delete on public.%I',p_table);
 execute format('create trigger academyos_change_feed_insert after insert on public.%I referencing new table as changed_rows for each statement execute function public.academyos_record_workspace_change(%s)',p_table,args);
 execute format('create trigger academyos_change_feed_update after update on public.%I referencing new table as changed_rows for each statement execute function public.academyos_record_workspace_change(%s)',p_table,args);
 execute format('create trigger academyos_change_feed_delete after delete on public.%I referencing old table as changed_rows for each statement execute function public.academyos_record_workspace_change(%s)',p_table,args);
end $$;
revoke all on function public.academyos_attach_change_feed(text,text,text,text) from public,anon,authenticated;

-- Every tenant table with its own workspace_id, except audit and read-receipt logs that change on views.
do $$
declare item record;
begin
 for item in
  select c.table_name from information_schema.columns c
  join information_schema.tables t on t.table_schema=c.table_schema and t.table_name=c.table_name and t.table_type='BASE TABLE'
  where c.table_schema='public' and c.column_name='workspace_id' and c.table_name like 'academyos\_%'
   and c.table_name <> 'academyos_workspace_events'
   and c.table_name !~ '(_audit|_access_log|_reads)$'
   and c.table_name not in ('academyos_director_attendance_views','academyos_visitor_pass_counters','academyos_vaccination_consent_exports')
   and c.table_name !~ '^academyos_platform_'
  order by 1
 loop
  perform public.academyos_attach_change_feed(item.table_name);
 end loop;
end $$;

-- Child tables that reach their school through a parent row.
do $$
declare item record;
begin
 for item in select * from (values
  ('academyos_admission_appointments','academyos_admissions','id','admission_id'),
  ('academyos_admission_events','academyos_admissions','id','admission_id'),
  ('academyos_admission_sibling_confirmations','academyos_admissions','id','admission_id'),
  ('academyos_attendance_registers','academyos_timetable_periods','id','period_id'),
  ('academyos_attendance_entries','academyos_timetable_periods','id','period_id'),
  ('academyos_calendar_permission_slips','academyos_school_calendar_events','id','event_id'),
  ('academyos_calendar_permission_responses','academyos_school_calendar_events','id','event_id'),
  ('academyos_counselling_summary_recipients','academyos_counselling_parent_summaries','id','summary_id'),
  ('academyos_custom_department_compliance_events','academyos_custom_department_records','id','record_id'),
  ('academyos_custom_department_group_members','academyos_custom_department_records','id','group_id'),
  ('academyos_custom_department_loans','academyos_custom_department_records','id','item_id'),
  ('academyos_custom_department_request_approvals','academyos_custom_department_records','id','request_id'),
  ('academyos_department_notice_recipients','academyos_family_notices','id','notice_id'),
  ('academyos_family_notice_receipts','academyos_family_notices','id','notice_id'),
  ('academyos_family_notice_recipients','academyos_family_notices','id','notice_id'),
  ('academyos_fee_receipts','academyos_fee_charges','id','charge_id'),
  ('academyos_homework_reviews','academyos_homework','id','homework_id'),
  ('academyos_lesson_plans','academyos_syllabus_topics','id','topic_id'),
  ('academyos_marks_entries','academyos_marks_windows','id','window_id'),
  ('academyos_medical_camp_attendance','academyos_medical_camps','id','camp_id'),
  ('academyos_medical_vaccination_alerts','academyos_medical_camps','id','camp_id'),
  ('academyos_parent_teacher_messages','academyos_parent_teacher_threads','id','thread_id'),
  ('academyos_report_cards','academyos_report_runs','id','run_id'),
  ('academyos_store_stock_alerts','academyos_uniform_book_store_items','id','item_id'),
  ('academyos_transport_alerts','academyos_family_links','id','family_link_id'),
  ('academyos_uniform_book_store_returns','academyos_uniform_book_store_orders','id','order_id'),
  ('academyos_vaccination_consents','academyos_medical_camps','id','camp_id')
 ) as v(child,parent,parent_key,child_column)
 loop
  if to_regclass('public.'||item.child) is not null and to_regclass('public.'||item.parent) is not null then
   perform public.academyos_attach_change_feed(item.child,item.parent,item.parent_key,item.child_column);
  end if;
 end loop;
end $$;

-- School configuration saves (profile, roster, classes, campuses) bump the revision.
create or replace function public.academyos_record_workspace_config_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin
  insert into public.academyos_workspace_events(workspace_id,source,op) values (new.id,'academyos_workspaces','update');
 exception when others then
  raise warning 'academyos change feed skipped workspace %: %', new.id, sqlerrm;
 end;
 return null;
end $$;
revoke all on function public.academyos_record_workspace_config_change() from public,anon,authenticated;
drop trigger if exists academyos_change_feed_config on public.academyos_workspaces;
create trigger academyos_change_feed_config after update on public.academyos_workspaces
 for each row when (old.revision is distinct from new.revision or old.school_name is distinct from new.school_name
  or old.slug is distinct from new.slug or old.configuration is distinct from new.configuration)
 execute function public.academyos_record_workspace_config_change();

commit;
notify pgrst, 'reload schema';
