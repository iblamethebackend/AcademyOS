begin;

create index academyos_homework_daily_publication
 on public.academyos_homework (workspace_id,published_at) where published_at is not null;
create index academyos_homework_daily_grading
 on public.academyos_homework_reviews (updated_at,homework_id) where status = 'graded';
create index academyos_marks_pending_deadlines
 on public.academyos_marks_windows (workspace_id,closes_on) where closed_at is null and submitted_at is null;
create index academyos_marks_daily_submissions
 on public.academyos_marks_windows (workspace_id,submitted_at) where submitted_at is not null;

create function public.academyos_director_today(p_workspace uuid, p_date date, p_timezone text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
 with day_bounds as (
  select p_date::timestamp at time zone p_timezone as day_start,
   (p_date + 1)::timestamp at time zone p_timezone as day_end
 ), day_periods as (
  select period.id, period.class_id, period.teacher_member_id, period.cover_teacher_member_id,
   period.subject, period.starts_at, period.ends_at, period.room, register.status, register.finalized_at
  from public.academyos_timetable_periods period
  left join public.academyos_attendance_registers register on register.period_id = period.id
  where period.workspace_id = p_workspace and period.school_date = p_date
 ), finalized as (
  select period.id, period.class_id, period.starts_at, entry.student_id, entry.status
  from day_periods period
  join public.academyos_attendance_entries entry on entry.period_id = period.id
  where period.status = 'finalized' and entry.status in ('Present','Late','Absent','Excused')
 ), period_counts as (
  select id,
   count(*) filter (where status = 'Present') as present, count(*) filter (where status = 'Late') as late,
   count(*) filter (where status = 'Absent') as absent, count(*) filter (where status = 'Excused') as excused
  from finalized group by id
 ), latest_student_mark as (
  select distinct on (student_id) class_id,status
  from finalized
  order by student_id,starts_at desc,id desc
 ), attendance_by_class as (
  select class_id,
   count(*) filter (where status = 'Present') as present, count(*) filter (where status = 'Late') as late,
   count(*) filter (where status = 'Absent') as absent, count(*) filter (where status = 'Excused') as excused
  from latest_student_mark group by class_id
 ), homework_activity as (
  select h.class_id,h.teacher_member_id,
   count(*) filter (where h.published_at >= bounds.day_start and h.published_at < bounds.day_end) as published,
   count(*) filter (where h.status = 'published' and h.due_date = p_date) as due,
   0::bigint as graded
  from public.academyos_homework h cross join day_bounds bounds
  where h.workspace_id = p_workspace and (
   (h.published_at >= bounds.day_start and h.published_at < bounds.day_end)
   or (h.status = 'published' and h.due_date = p_date)
  )
  group by h.class_id,h.teacher_member_id
  union all
  select h.class_id,h.teacher_member_id,0,0,count(*)
  from day_bounds bounds
  join public.academyos_homework_reviews review
   on review.status = 'graded' and review.updated_at >= bounds.day_start and review.updated_at < bounds.day_end
  join public.academyos_homework h on h.id = review.homework_id and h.workspace_id = p_workspace
  group by h.class_id,h.teacher_member_id
 ), marks_activity as (
  select win.class_id,win.teacher_member_id,
   count(*) filter (where win.opens_on <= p_date and win.closes_on >= p_date
    and win.closed_at is null and win.submitted_at is null) as open,
   count(*) filter (where win.closes_on = p_date and win.closed_at is null and win.submitted_at is null) as due,
   count(*) filter (where win.closes_on < p_date and win.closed_at is null and win.submitted_at is null) as overdue,
   count(*) filter (where win.submitted_at >= bounds.day_start and win.submitted_at < bounds.day_end) as submitted
  from public.academyos_marks_windows win cross join day_bounds bounds
  where win.workspace_id = p_workspace and (
   (win.opens_on <= p_date and win.closed_at is null and win.submitted_at is null)
   or (win.submitted_at >= bounds.day_start and win.submitted_at < bounds.day_end)
  )
  group by win.class_id,win.teacher_member_id
 )
 select jsonb_build_object(
  'periods', coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',p.id,'classId',p.class_id,'teacherId',p.teacher_member_id,'coverTeacherId',p.cover_teacher_member_id,
    'subject',p.subject,'startsAt',to_char(p.starts_at,'HH24:MI'),'endsAt',to_char(p.ends_at,'HH24:MI'),'room',p.room,
    'register',p.status,'onTime',coalesce(p.finalized_at <= ((p_date + p.ends_at) at time zone p_timezone),false),
    'counts',jsonb_build_object(
     'present',coalesce(c.present,0),'late',coalesce(c.late,0),'absent',coalesce(c.absent,0),'excused',coalesce(c.excused,0)
    )
   ) order by p.starts_at,p.class_id,p.id)
   from day_periods p left join period_counts c on c.id = p.id
  ),'[]'::jsonb),
  'attendance', coalesce((select jsonb_agg(jsonb_build_object(
   'classId',class_id,'present',present,'late',late,'absent',absent,'excused',excused
  )) from attendance_by_class),'[]'::jsonb),
  'homework', coalesce((select jsonb_agg(jsonb_build_object(
   'classId',class_id,'teacherId',teacher_member_id,'published',published,'due',due,'graded',graded
  )) from homework_activity),'[]'::jsonb),
  'marks', coalesce((select jsonb_agg(jsonb_build_object(
   'classId',class_id,'teacherId',teacher_member_id,'open',open,'due',due,'overdue',overdue,'submitted',submitted
  )) from marks_activity),'[]'::jsonb)
 );
$$;

create table public.academyos_director_attendance_views (
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 period_id uuid references public.academyos_timetable_periods(id) on delete set null,
 user_id uuid references auth.users(id) on delete set null,
 viewed_at timestamptz not null default now()
);
create index academyos_director_attendance_views_school
 on public.academyos_director_attendance_views (workspace_id,viewed_at);
alter table public.academyos_director_attendance_views enable row level security;
revoke all on public.academyos_director_attendance_views from public, anon, authenticated;
grant insert,select on public.academyos_director_attendance_views to service_role;

create function public.academyos_director_absent_students(
 p_workspace uuid, p_workspace_revision integer, p_period uuid, p_date date, p_actor uuid
)
returns table(class_id text, student_ids text[])
language plpgsql security invoker set search_path = ''
as $$
declare
 school_class text;
begin
 -- The application has already verified the Director assignment at this workspace revision.
 perform 1 from public.academyos_workspaces where id = p_workspace and revision = p_workspace_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reload Director Today.';
 end if;

 select period.class_id into school_class
 from public.academyos_timetable_periods period
 join public.academyos_attendance_registers register on register.period_id = period.id
 where period.id = p_period and period.workspace_id = p_workspace and period.school_date = p_date
  and register.status = 'finalized';
 if not found then return; end if;

 insert into public.academyos_director_attendance_views (workspace_id,period_id,user_id) values (p_workspace,p_period,p_actor);

 return query select school_class,array(
  select student_id from public.academyos_attendance_entries where period_id = p_period and status = 'Absent'
 );
end;
$$;

revoke all on function public.academyos_director_today(uuid,date,text),
 public.academyos_director_absent_students(uuid,integer,uuid,date,uuid) from public, anon, authenticated;
grant execute on function public.academyos_director_today(uuid,date,text),
 public.academyos_director_absent_students(uuid,integer,uuid,date,uuid) to service_role;

commit;
