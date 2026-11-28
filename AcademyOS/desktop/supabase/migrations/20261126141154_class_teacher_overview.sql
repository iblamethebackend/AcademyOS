begin;

create function public.academyos_class_teacher_overview(
 p_workspace uuid, p_revision integer, p_teacher text, p_class text, p_from date, p_through date
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
 with assigned_class as (
  select cls.value as roster, school.configuration as setup
  from public.academyos_workspaces school
  cross join lateral jsonb_array_elements(school.configuration->'classes') cls
  where school.id = p_workspace and school.revision = p_revision
   and cls.value->>'id' = p_class and cls.value->>'classTeacherId' = p_teacher
   and p_through - p_from between 0 and 30
 ), roster as (
  select distinct student.value->>'id' as student_id
  from assigned_class
  cross join lateral jsonb_array_elements(assigned_class.setup->'students') student
  where assigned_class.roster->'studentIds' ? (student.value->>'id')
 ), daily_marks as (
  select distinct on (entry.student_id, period.school_date) entry.student_id, period.school_date, entry.status
  from public.academyos_timetable_periods period
  join public.academyos_attendance_registers register on register.period_id = period.id and register.status = 'finalized'
  join public.academyos_attendance_entries entry on entry.period_id = period.id
  join roster on roster.student_id = entry.student_id
  where period.workspace_id = p_workspace and period.class_id = p_class
   and period.school_date between p_from and p_through
   and entry.status in ('Present','Late','Absent','Excused')
  order by entry.student_id, period.school_date, period.starts_at desc, period.id desc
 ), contacts as (
  select link.student_id, link.email
  from public.academyos_family_links link
  join roster on roster.student_id = link.student_id
  where link.workspace_id = p_workspace and link.role = 'guardian'
   and link.user_id is not null and link.accepted_at is not null and link.revoked_at is null
   and exists (select 1 from assigned_class where setup->'brand'->'parentPortal' = 'true'::jsonb)
 )
 select jsonb_build_object(
  'marks', coalesce((select jsonb_agg(jsonb_build_object(
   'studentId', student_id, 'date', school_date, 'status', status
  ) order by student_id, school_date desc) from daily_marks), '[]'),
  'contacts', coalesce((select jsonb_agg(jsonb_build_object(
   'studentId', student_id, 'email', email
  ) order by student_id, email) from contacts), '[]')
 )
 from assigned_class;
$$;

revoke all on function public.academyos_class_teacher_overview(uuid,integer,text,text,date,date) from public,anon,authenticated;
grant execute on function public.academyos_class_teacher_overview(uuid,integer,text,text,date,date) to service_role;

commit;
