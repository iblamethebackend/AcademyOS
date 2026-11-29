begin;

create table public.academyos_hostel_roll_call (
 workspace_id uuid not null,
 campus_id text not null,
 student_id text not null,
 assignment_id uuid not null,
 night_date date not null check (isfinite(night_date)),
 status text not null check (status in ('present','absent')),
 revision integer not null default 1 check (revision>0),
 marked_by uuid not null,
 marked_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,campus_id,night_date,student_id),
 foreign key(workspace_id,campus_id,student_id,assignment_id)
  references public.academyos_hostel_assignments(workspace_id,campus_id,student_id,id) on delete cascade
);

create index academyos_hostel_roll_call_assignment
 on public.academyos_hostel_roll_call(workspace_id,campus_id,student_id,assignment_id);
create index academyos_hostel_leave_departures
 on public.academyos_hostel_leave(workspace_id,campus_id,student_id,departed_at desc)
 where status='approved' and departed_at is not null;

alter table public.academyos_hostel_roll_call enable row level security;
revoke all on public.academyos_hostel_roll_call from public,anon,authenticated,service_role;
grant select,insert,update(assignment_id,status,revision,marked_by,marked_at)
 on public.academyos_hostel_roll_call to service_role;

-- The evening's roll call remains current until 06:00 on the next school day.
create function public.academyos_hostel_roll_call_night(p_at timestamptz,p_timezone text)
returns date language sql stable strict security invoker set search_path=''
as $$
 select ((p_at at time zone p_timezone)-interval '6 hours')::date;
$$;

create function public.academyos_hostel_roll_call_leave(
 p_workspace uuid,p_campus text,p_student text,p_at timestamptz
)
returns table(expected_return_at timestamptz,returned_at timestamptz)
language sql stable security invoker set search_path=''
as $$
 select l.expected_return_at,case when l.returned_at<=p_at then l.returned_at end
 from public.academyos_hostel_leave l
 where l.workspace_id=p_workspace and l.campus_id=p_campus and l.student_id=p_student
  and l.status='approved' and l.departed_at<=p_at
 order by l.departed_at desc,l.id limit 1;
$$;

create function public.academyos_read_hostel_roll_call(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
 p_view text,p_page integer,p_timezone text
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 checked_at timestamptz:=statement_timestamp();
 night date:=public.academyos_hostel_roll_call_night(checked_at,p_timezone);
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_view is null or p_view not in ('all','unaccounted','leave')
  or p_page is null or p_page not between 0 and 10000 or night is null then
  raise exception using errcode='22023',message='Choose a valid roll call view.';
 end if;

 return (
  with roster as materialized (
   select a.id as assignment_id,a.campus_id,a.student_id,student->>'name' as name,
    nullif(student->>'admissionNo','') as reference,r.name as room_name,
    case when l.expected_return_at is not null and l.returned_at is null then 'on_leave'
     when l.returned_at>m.marked_at then 'unmarked'
     else coalesce(m.status,'unmarked') end as status,
    case when l.returned_at is null then l.expected_return_at end as expected_return_at,
    coalesce(l.returned_at is null and l.expected_return_at<=checked_at,false) as overdue,
    coalesce(m.revision,0) as revision
   from public.academyos_hostel_assignments a
   join jsonb_array_elements(school.configuration->'students') student on student->>'id'=a.student_id
   join public.academyos_hostel_rooms r on r.workspace_id=p_workspace and r.campus_id=a.campus_id and r.id=a.room_id
   left join public.academyos_hostel_roll_call m
    on m.workspace_id=p_workspace and m.campus_id=a.campus_id and m.student_id=a.student_id and m.night_date=night
   left join lateral public.academyos_hostel_roll_call_leave(p_workspace,a.campus_id,a.student_id,checked_at) l on true
   where a.workspace_id=p_workspace and a.campus_id=any(assigned) and a.released_at is null
    and public.academyos_certificate_campus(school.configuration,a.student_id)->>'id'=a.campus_id
  ), checked as materialized (
   select *,status in ('unmarked','absent') or overdue as unaccounted from roster
  ), visible as (
   select * from checked
   where p_view='all' or (p_view='unaccounted' and unaccounted) or (p_view='leave' and status='on_leave')
   order by lower(name),campus_id,student_id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by lower(name),campus_id,student_id) as n from visible
  )
  select jsonb_build_object(
   'date',night,'timezone',p_timezone,
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
    from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),'[]'),
   'counts',(select jsonb_build_object(
    'present',count(*) filter(where status='present'),'absent',count(*) filter(where status='absent'),
    'onLeave',count(*) filter(where status='on_leave'),'unaccounted',count(*) filter(where unaccounted)
   ) from checked),
   'records',coalesce((select jsonb_agg(jsonb_build_object(
    'assignmentId',assignment_id,'campusId',campus_id,'studentId',student_id,'name',name,'reference',reference,
    'roomName',room_name,'status',status,'expectedReturnAt',expected_return_at,'overdue',overdue,'revision',revision
   ) order by n) from numbered where n<=20),'[]'),
   'hasMore',exists(select 1 from numbered where n>20)
  )
 );
end;
$$;

create function public.academyos_mark_hostel_roll_call(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_assignment uuid,p_night date,
 p_timezone text,p_status text,p_expected integer
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assignment public.academyos_hostel_assignments;
 latest_leave record;
 saved public.academyos_hostel_roll_call;
 checked_at timestamptz;
begin
 if p_assignment is null or p_night is null or not isfinite(p_night) or p_timezone is null
  or p_status is null or p_status not in ('present','absent')
  or p_expected is null or p_expected not between 0 and 2147483646 then
  raise exception using errcode='22023',message='Choose a boarder and mark them present or absent.';
 end if;

 select * into assignment from public.academyos_hostel_assignments a
 where a.id=p_assignment and a.workspace_id=p_workspace and a.released_at is null
  and a.campus_id in (select public.academyos_approval_campuses(school.configuration,p_member)) for share;
 if not found or not exists (
  select 1 from public.academyos_department_asset_borrowers(
   school.configuration,assignment.campus_id,'student','',assignment.student_id)
 ) then raise exception using errcode='42501',message='Choose a boarder with an active bed at your assigned campus.'; end if;

 -- Serialize checks and marks with departures for this student.
 perform pg_advisory_xact_lock(hashtextextended('academyos:hostel-leave:'||p_workspace::text||':'||assignment.student_id,0));
 checked_at:=clock_timestamp();
 if p_night is distinct from public.academyos_hostel_roll_call_night(checked_at,p_timezone) then
  raise exception using errcode='40001',message='The roll call night changed. Review the current roster and try again.';
 end if;
 select * into latest_leave from public.academyos_hostel_roll_call_leave(
  p_workspace,assignment.campus_id,assignment.student_id,checked_at
 );
 if found and latest_leave.returned_at is null then
  raise exception using errcode='40001',message='This boarder is out on approved leave. Record their return before marking roll call.';
 end if;

 select * into saved from public.academyos_hostel_roll_call m
 where m.workspace_id=p_workspace and m.campus_id=assignment.campus_id
  and m.night_date=p_night and m.student_id=assignment.student_id for update;
 if found and saved.status=p_status and saved.marked_at>=coalesce(latest_leave.returned_at,'-infinity'::timestamptz)
  and (saved.revision=p_expected or (saved.revision=p_expected+1 and saved.marked_by=p_actor)) then return; end if;
 if coalesce(saved.revision,0)<>p_expected then
  raise exception using errcode='40001',message='This roll call mark changed. Review the roster and try again.';
 end if;

 if saved.revision is null then
  insert into public.academyos_hostel_roll_call(workspace_id,campus_id,student_id,assignment_id,night_date,status,marked_by,marked_at)
  values(p_workspace,assignment.campus_id,assignment.student_id,assignment.id,p_night,p_status,p_actor,checked_at);
 else
  update public.academyos_hostel_roll_call m
  set assignment_id=assignment.id,status=p_status,revision=m.revision+1,marked_by=p_actor,marked_at=checked_at
  where m.workspace_id=p_workspace and m.campus_id=assignment.campus_id and m.night_date=p_night and m.student_id=assignment.student_id;
 end if;
end;
$$;

revoke all on function public.academyos_hostel_roll_call_night(timestamptz,text),
 public.academyos_hostel_roll_call_leave(uuid,text,text,timestamptz),
 public.academyos_read_hostel_roll_call(uuid,integer,uuid,text,text,text,integer,text),
 public.academyos_mark_hostel_roll_call(uuid,integer,uuid,text,uuid,date,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_hostel_roll_call_night(timestamptz,text),
 public.academyos_hostel_roll_call_leave(uuid,text,text,timestamptz),
 public.academyos_read_hostel_roll_call(uuid,integer,uuid,text,text,text,integer,text),
 public.academyos_mark_hostel_roll_call(uuid,integer,uuid,text,uuid,date,text,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
