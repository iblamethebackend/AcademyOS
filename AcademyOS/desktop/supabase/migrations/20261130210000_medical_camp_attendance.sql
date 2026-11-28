begin;

create table public.academyos_medical_camp_attendance (
 camp_id uuid not null references public.academyos_medical_camps(id) on delete cascade,
 student_id text not null check(length(student_id) between 1 and 64),
 student_name text not null,
 student_reference text not null,
 status text not null check(status in ('attended','vaccinated','voided')),
 vaccine text not null default '' check(length(vaccine)<=100),
 batch text not null default '' check(length(batch)<=64),
 revision integer not null default 1 check(revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(camp_id,student_id),
 check(status='vaccinated' or (vaccine='' and batch=''))
);
create index academyos_medical_camp_attendance_order
 on public.academyos_medical_camp_attendance(camp_id,lower(student_name),student_id);

create table public.academyos_medical_camp_attendance_audit (
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 camp_id uuid not null references public.academyos_medical_camps(id) on delete cascade,
 student_id text not null,
 actor_id uuid not null,
 member_id text not null,
 purpose text not null check(purpose in ('register_read','student_lookup','record','correction','void')),
 record_revision integer,
 occurred_at timestamptz not null default clock_timestamp(),
 check((purpose='student_lookup' and record_revision is null)
    or (purpose<>'student_lookup' and record_revision is not null and record_revision>0))
);
create index academyos_medical_camp_attendance_audit_student
 on public.academyos_medical_camp_attendance_audit(workspace_id,camp_id,student_id,occurred_at desc);

alter table public.academyos_medical_camp_attendance enable row level security;
alter table public.academyos_medical_camp_attendance_audit enable row level security;
revoke all on public.academyos_medical_camp_attendance,public.academyos_medical_camp_attendance_audit
 from public,anon,authenticated,service_role;
revoke all on sequence public.academyos_medical_camp_attendance_audit_id_seq from public,anon,authenticated,service_role;

create function public.academyos_medical_camp_for_attendance(
 p_school jsonb,p_workspace uuid,p_member text,p_campus text,p_camp uuid
) returns public.academyos_medical_camps language plpgsql set search_path='' as $$
declare
 camp public.academyos_medical_camps;
begin
 if not exists(select 1 from public.academyos_approval_campuses(p_school,p_member) c(id) where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 select * into camp from public.academyos_medical_camps
  where id=p_camp and workspace_id=p_workspace and campus_id=p_campus for share;
 if not found then
  raise exception using errcode='42501',message='This camp is outside your assigned access.';
 end if;
 return camp;
end;
$$;

create function public.academyos_medical_camp_attendance_open(p_school jsonb,p_camp public.academyos_medical_camps)
 returns boolean language sql stable set search_path='' as $$
 select p_camp.status='scheduled' and p_camp.camp_on+p_camp.starts_at<=
   (statement_timestamp() at time zone
    coalesce((select name from pg_timezone_names where name=p_school->'school'->>'timezone'),'UTC'));
$$;

create function public.academyos_read_medical_camp_attendance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_view text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 can_edit boolean;
 records jsonb;
 has_more boolean;
begin
 if p_view is null or p_view not in ('register','students') or p_page is null or p_page not between 0 and 10000
  or p_query is null or length(p_query)>100 or (p_view='students' and (length(btrim(p_query))<2 or p_page<>0)) then
  raise exception using errcode='22023',message='Choose a valid camp register view.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp := public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 can_edit := public.academyos_medical_camp_attendance_open(school,camp);

 if p_view='students' then
  if not can_edit then
   raise exception using errcode='40001',message='The camp is not open for attendance.';
  end if;
  with students as materialized (
   select s.id,s.name,s.reference
   from public.academyos_department_asset_borrowers(school,p_campus,'student',btrim(p_query),null) s
   where not exists(select 1 from public.academyos_medical_camp_attendance a
    where a.camp_id=p_camp and a.student_id=s.id)
  ), logged as (
   insert into public.academyos_medical_camp_attendance_audit(workspace_id,camp_id,student_id,actor_id,member_id,purpose)
   select p_workspace,p_camp,id,p_actor,p_member,'student_lookup' from students order by id
   returning student_id
  )
  select coalesce(jsonb_agg(to_jsonb(s) order by lower(s.name),s.id),'[]'::jsonb)
  into records from students s join logged l on l.student_id=s.id;
  return jsonb_build_object('records',records);
 end if;

 with page as materialized (
  select student_id,student_name,student_reference,status,vaccine,batch,revision
  from public.academyos_medical_camp_attendance a
  where a.camp_id=p_camp and (p_query='' or strpos(lower(student_name),lower(p_query))>0
    or strpos(lower(student_reference),lower(p_query))>0)
  order by lower(student_name),student_id
  limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by lower(student_name),student_id) n from page
 ), logged as (
  insert into public.academyos_medical_camp_attendance_audit(workspace_id,camp_id,student_id,actor_id,member_id,purpose,record_revision)
  select p_workspace,p_camp,student_id,p_actor,p_member,'register_read',revision
  from numbered where n<=20 order by student_id
  returning student_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',a.student_id,'name',a.student_name,'reference',a.student_reference,'status',a.status,
  'vaccine',a.vaccine,'batch',a.batch,'revision',a.revision
 ) order by a.n),'[]'::jsonb),(select count(*)>20 from numbered)
 into records,has_more from numbered a join logged l on l.student_id=a.student_id;
 return jsonb_build_object('records',records,'hasMore',has_more,'canEdit',can_edit);
end;
$$;

create function public.academyos_write_medical_camp_attendance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_student text,
 p_expected integer,p_status text,p_vaccine text,p_batch text
) returns void language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 student record;
 previous public.academyos_medical_camp_attendance;
 revision_after integer;
begin
 p_vaccine := btrim(p_vaccine);
 p_batch := btrim(p_batch);
 if p_student is null or length(p_student) not between 1 and 64 or p_expected is null or p_expected not between 0 and 2147483646
  or p_status is null or p_status not in ('attended','vaccinated','voided')
  or (p_expected=0 and p_status='voided')
  or p_vaccine is null or length(p_vaccine)>100 or p_vaccine ~ '[[:cntrl:]]'
  or p_batch is null or length(p_batch)>64 or p_batch ~ '[[:cntrl:]]'
  or (p_status<>'vaccinated' and (p_vaccine<>'' or p_batch<>'')) then
  raise exception using errcode='22023',message='Check the attendance and vaccination details.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp := public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if not public.academyos_medical_camp_attendance_open(school,camp) then
  raise exception using errcode='40001',message='You can record attendance after the camp starts.';
 end if;

 select * into previous from public.academyos_medical_camp_attendance
  where camp_id=p_camp and student_id=p_student for update;
 if found then
  if (previous.status,previous.vaccine,previous.batch)=(p_status,p_vaccine,p_batch)
   and (previous.revision=p_expected or (previous.revision=p_expected+1 and previous.updated_by=p_actor)) then
   return;
  end if;
  if previous.revision<>p_expected then
   raise exception using errcode='40001',message='An entry already exists or has changed. Refresh the register and open the student’s entry.';
  end if;
  update public.academyos_medical_camp_attendance
   set status=p_status,vaccine=p_vaccine,batch=p_batch,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
   where camp_id=p_camp and student_id=p_student returning revision into revision_after;
 else
  if p_expected<>0 then
   raise exception using errcode='40001',message='This entry has changed. Refresh the register and try again.';
  end if;
  select * into student from public.academyos_department_asset_borrowers(school,p_campus,'student','',p_student);
  if not found then
   raise exception using errcode='42501',message='The student is outside this camp’s campus.';
  end if;
  insert into public.academyos_medical_camp_attendance(camp_id,student_id,student_name,student_reference,status,vaccine,batch,updated_by)
  values(p_camp,p_student,student.name,student.reference,p_status,p_vaccine,p_batch,p_actor)
  on conflict(camp_id,student_id) do nothing returning revision into revision_after;
  if not found then
   raise exception using errcode='40001',message='An entry already exists. Refresh the register and open the student’s entry.';
  end if;
 end if;

 insert into public.academyos_medical_camp_attendance_audit(workspace_id,camp_id,student_id,actor_id,member_id,purpose,record_revision)
 values(p_workspace,p_camp,p_student,p_actor,p_member,
  case when p_status='voided' then 'void' when p_expected=0 then 'record' else 'correction' end,revision_after);
end;
$$;

-- Keep the camp date and cancellation state consistent with its attendance register.
create function public.academyos_guard_medical_camp_attendance()
 returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.academyos_medical_camp_attendance a where a.camp_id=old.id and a.status<>'voided') then
  raise exception using errcode='40001',message='Attendance is already recorded. Keep this camp on its original date.';
 end if;
 return new;
end;
$$;

create trigger academyos_guard_medical_camp_attendance
 before update of camp_on,status on public.academyos_medical_camps for each row
 when (old.camp_on is distinct from new.camp_on or old.status is distinct from new.status)
 execute function public.academyos_guard_medical_camp_attendance();

revoke all on function public.academyos_medical_camp_for_attendance(jsonb,uuid,text,text,uuid),
 public.academyos_medical_camp_attendance_open(jsonb,public.academyos_medical_camps),
 public.academyos_guard_medical_camp_attendance(),
 public.academyos_read_medical_camp_attendance(uuid,integer,uuid,text,text,uuid,text,text,integer),
 public.academyos_write_medical_camp_attendance(uuid,integer,uuid,text,text,uuid,text,integer,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_medical_camp_attendance(uuid,integer,uuid,text,text,uuid,text,text,integer),
 public.academyos_write_medical_camp_attendance(uuid,integer,uuid,text,text,uuid,text,integer,text,text,text) to service_role;

notify pgrst,'reload schema';
commit;
