begin;

alter table public.academyos_timetable_periods
 add column cover_teacher_member_id text check (length(cover_teacher_member_id) between 1 and 64),
 add column cover_assigned_by uuid references auth.users(id) on delete set null,
 add column cover_assigned_at timestamptz,
 add constraint academyos_cover_differs_from_teacher check (cover_teacher_member_id <> teacher_member_id);

create index academyos_periods_cover_teacher_day
 on public.academyos_timetable_periods (workspace_id, cover_teacher_member_id, school_date, starts_at)
 where cover_teacher_member_id is not null;

create function public.academyos_check_period_cover()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
 if tg_op = 'DELETE' then
  if old.cover_teacher_member_id is not null and exists (
   select 1 from public.academyos_workspaces where id = old.workspace_id
  ) then
   raise exception using errcode = '40001', message = 'Ask the front office to remove cover before removing this period.';
  end if;
  return old;
 end if;

 if tg_op = 'UPDATE' then
  if old.cover_teacher_member_id is not null and
     (new.class_id, new.teacher_member_id, new.subject, new.school_date, new.starts_at, new.ends_at, new.room)
       is distinct from
     (old.class_id, old.teacher_member_id, old.subject, old.school_date, old.starts_at, old.ends_at, old.room) then
   raise exception using errcode = '40001', message = 'Ask the front office to remove cover before editing this period.';
  end if;
 end if;

 -- Both timetable scheduling and cover assignments hold the workspace lock.
 if exists (
  select 1 from public.academyos_timetable_periods other
  where other.workspace_id = new.workspace_id and other.school_date = new.school_date
    and other.id <> new.id and other.starts_at < new.ends_at and new.starts_at < other.ends_at
    and (other.cover_teacher_member_id = new.teacher_member_id
         or new.cover_teacher_member_id in (other.teacher_member_id, other.cover_teacher_member_id))
 ) then
  raise exception using errcode = '40001', message = 'The teacher already has a period or cover at that time.';
 end if;
 return new;
end;
$$;

create trigger academyos_check_period_cover
 before insert or update or delete on public.academyos_timetable_periods
 for each row execute function public.academyos_check_period_cover();
revoke all on function public.academyos_check_period_cover() from public, anon, authenticated;
grant execute on function public.academyos_check_period_cover() to service_role;

create function public.academyos_set_period_cover(
 p_workspace uuid, p_workspace_revision integer, p_period uuid, p_period_revision integer,
 p_actor uuid, p_cover_teacher_member text
)
returns public.academyos_timetable_periods
language plpgsql security invoker set search_path = ''
as $$
declare
 period public.academyos_timetable_periods;
begin
 -- The route verifies the caller's Front office role and the substitute's active Teacher role.
 perform 1 from public.academyos_workspaces
 where id = p_workspace and revision = p_workspace_revision for update;
 if not found then
  raise exception using errcode = '40001', message = 'School assignments changed. Reload the timetable and try again.';
 end if;

 select * into period from public.academyos_timetable_periods
 where id = p_period and workspace_id = p_workspace and revision = p_period_revision;
 if not found then
  raise exception using errcode = '40001', message = 'This period changed. Reload the timetable and try again.';
 end if;
 if period.teacher_member_id = p_cover_teacher_member then
  raise exception using errcode = '22023', message = 'Choose a different teacher to cover this period.';
 end if;
 if period.cover_teacher_member_id is not distinct from p_cover_teacher_member then
  return period;
 end if;
 if exists (select 1 from public.academyos_attendance_registers where period_id = p_period) then
  raise exception using errcode = '40001', message = 'Cover is locked once attendance has been saved.';
 end if;

 update public.academyos_timetable_periods
 set cover_teacher_member_id = p_cover_teacher_member,
     cover_assigned_by = case when p_cover_teacher_member is not null then p_actor end,
     cover_assigned_at = case when p_cover_teacher_member is not null then now() end,
     revision = revision + 1
 where id = p_period and workspace_id = p_workspace returning * into period;
 return period;
end;
$$;

revoke all on function public.academyos_set_period_cover(uuid,integer,uuid,integer,uuid,text)
 from public, anon, authenticated;
grant execute on function public.academyos_set_period_cover(uuid,integer,uuid,integer,uuid,text) to service_role;

create or replace function public.academyos_save_attendance_register(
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
  and coalesce(cover_teacher_member_id, teacher_member_id) = p_teacher_member;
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

commit;
