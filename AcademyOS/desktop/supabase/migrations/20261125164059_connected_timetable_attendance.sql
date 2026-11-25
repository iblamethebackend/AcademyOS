begin;

create table public.academyos_timetable_periods (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 class_id text not null check (length(class_id) between 1 and 64),
 teacher_member_id text not null check (length(teacher_member_id) between 1 and 64),
 subject text not null check (length(btrim(subject)) between 1 and 60),
 school_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at > starts_at),
 room text not null default '' check (length(room) <= 60),
 revision integer not null default 1 check (revision > 0)
);
create index academyos_periods_workspace_day
 on public.academyos_timetable_periods (workspace_id, school_date, starts_at);
create index academyos_periods_teacher_day
 on public.academyos_timetable_periods (workspace_id, teacher_member_id, school_date, starts_at);

create table public.academyos_attendance_registers (
 period_id uuid primary key references public.academyos_timetable_periods(id) on delete cascade,
 status text not null check (status in ('draft','finalized')),
 revision integer not null default 1 check (revision > 0),
 saved_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 finalized_at timestamptz,
 check ((status = 'finalized') = (finalized_at is not null))
);

create table public.academyos_attendance_entries (
 period_id uuid not null references public.academyos_attendance_registers(period_id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 status text not null check (status in ('Unmarked','Present','Absent','Late','Excused','Not scheduled')),
 primary key (period_id, student_id)
);

alter table public.academyos_timetable_periods enable row level security;
alter table public.academyos_attendance_registers enable row level security;
alter table public.academyos_attendance_entries enable row level security;
revoke all on public.academyos_timetable_periods, public.academyos_attendance_registers,
 public.academyos_attendance_entries from public, anon, authenticated;
grant select, insert, update, delete on public.academyos_timetable_periods,
 public.academyos_attendance_registers, public.academyos_attendance_entries to service_role;

create function public.academyos_save_timetable_period(
 p_workspace uuid, p_owner uuid, p_workspace_revision integer,
 p_period uuid, p_expected_revision integer, p_operation text, p_details jsonb
)
returns public.academyos_timetable_periods
language plpgsql security invoker set search_path = ''
as $$
declare
 period public.academyos_timetable_periods;
 planned_date date;
 planned_start time;
 planned_end time;
begin
 -- Serialize timetable writes with setup changes and register creation.
 perform 1 from public.academyos_workspaces
 where id = p_workspace and owner_id = p_owner and revision = p_workspace_revision
 for update;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reload the timetable and try again.';
 end if;

 if p_period is not null then
  select * into period from public.academyos_timetable_periods
  where id = p_period and workspace_id = p_workspace and revision = p_expected_revision;
  if not found then
   raise exception using errcode = '40001', message = 'This period changed. Reload the timetable and try again.';
  end if;
  if exists (select 1 from public.academyos_attendance_registers where period_id = p_period) then
   raise exception using errcode = '40001', message = 'This period is locked for timetable changes.';
  end if;
 end if;

 if p_operation = 'delete' and p_period is not null then
  delete from public.academyos_timetable_periods where id = p_period and workspace_id = p_workspace;
  return period;
 end if;
 if p_operation is distinct from 'save' then
  raise exception using errcode = '22023', message = 'Choose a timetable action.';
 end if;

 planned_date := (p_details->>'date')::date;
 planned_start := (p_details->>'startsAt')::time;
 planned_end := (p_details->>'endsAt')::time;
 if exists (
  select 1 from public.academyos_timetable_periods other
  where other.workspace_id = p_workspace and other.school_date = planned_date
    and other.id is distinct from p_period
    and (other.class_id = p_details->>'classId' or other.teacher_member_id = p_details->>'teacherId')
    and other.starts_at < planned_end and planned_start < other.ends_at
 ) then
  raise exception using errcode = '40001', message = 'The class or teacher already has a period at that time.';
 end if;

 if p_period is null then
  insert into public.academyos_timetable_periods
   (workspace_id, class_id, teacher_member_id, subject, school_date, starts_at, ends_at, room)
  values (p_workspace, p_details->>'classId', p_details->>'teacherId', p_details->>'subject',
   planned_date, planned_start, planned_end, p_details->>'room') returning * into period;
 else
  update public.academyos_timetable_periods
  set class_id = p_details->>'classId', teacher_member_id = p_details->>'teacherId',
   subject = p_details->>'subject', school_date = planned_date, starts_at = planned_start,
   ends_at = planned_end, room = p_details->>'room', revision = revision + 1
  where id = p_period and workspace_id = p_workspace returning * into period;
 end if;
 return period;
end;
$$;

create function public.academyos_save_attendance_register(
 p_workspace uuid, p_workspace_revision integer, p_period uuid, p_period_revision integer,
 p_teacher_member text, p_user uuid, p_expected_revision integer, p_status text, p_entries jsonb
)
returns public.academyos_attendance_registers
language plpgsql security invoker set search_path = ''
as $$
declare
 register public.academyos_attendance_registers;
begin
 -- The application verifies the Teacher role, subject assignment and exact roster at this revision.
 perform 1 from public.academyos_workspaces
 where id = p_workspace and revision = p_workspace_revision for update;
 if not found then
  raise exception using errcode = '40001', message = 'School assignments changed. Reload the register and try again.';
 end if;
 perform 1 from public.academyos_timetable_periods
 where id = p_period and workspace_id = p_workspace and revision = p_period_revision
  and teacher_member_id = p_teacher_member;
 if not found then
  raise exception using errcode = '40001', message = 'The scheduled period changed. Reload the register and try again.';
 end if;

 select * into register from public.academyos_attendance_registers where period_id = p_period;
 if coalesce(register.revision, 0) is distinct from p_expected_revision then
  raise exception using errcode = '40001', message = 'Attendance changed. Reload the register and try again.';
 end if;
 if register.status = 'finalized' then
  raise exception using errcode = '40001', message = 'Attendance for this period has already been finalized.';
 end if;
 if jsonb_typeof(p_entries) is distinct from 'array' then
  raise exception using errcode = '22023', message = 'Enter attendance for this class.';
 end if;
 if jsonb_array_length(p_entries) not between 1 and 1000
    or (p_status = 'finalized' and exists (
      select 1 from jsonb_array_elements(p_entries) as entry where entry->>'status' = 'Unmarked'
    )) then
  raise exception using errcode = '22023', message = 'Check all attendance entries and try again.';
 end if;

 insert into public.academyos_attendance_registers (period_id, status, revision, saved_by, finalized_at)
 values (p_period, p_status, p_expected_revision + 1, p_user,
   case when p_status = 'finalized' then now() end)
 on conflict (period_id) do update
 set status = excluded.status, revision = excluded.revision, saved_by = excluded.saved_by,
   finalized_at = excluded.finalized_at, updated_at = now()
 returning * into register;

 delete from public.academyos_attendance_entries where period_id = p_period;
 insert into public.academyos_attendance_entries (period_id, student_id, status)
 select p_period, entry."studentId", entry.status
 from jsonb_to_recordset(p_entries) as entry("studentId" text, status text);
 return register;
end;
$$;

revoke all on function public.academyos_save_timetable_period(uuid,uuid,integer,uuid,integer,text,jsonb)
 from public, anon, authenticated;
revoke all on function public.academyos_save_attendance_register(uuid,integer,uuid,integer,text,uuid,integer,text,jsonb)
 from public, anon, authenticated;
grant execute on function public.academyos_save_timetable_period(uuid,uuid,integer,uuid,integer,text,jsonb)
 to service_role;
grant execute on function public.academyos_save_attendance_register(uuid,integer,uuid,integer,text,uuid,integer,text,jsonb)
 to service_role;

commit;
