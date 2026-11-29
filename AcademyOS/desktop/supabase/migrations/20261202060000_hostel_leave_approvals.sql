begin;

alter table public.academyos_hostel_assignments
 add constraint academyos_hostel_assignment_resident_key unique(workspace_id,campus_id,student_id,id);

create table public.academyos_hostel_leave (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 student_id text not null,
 assignment_id uuid not null,
 reason text not null check (length(btrim(reason)) between 1 and 300),
 starts_at timestamptz not null,
 expected_return_at timestamptz not null check (expected_return_at>starts_at),
 requested_by uuid not null,
 requested_at timestamptz not null default now(),
 status text not null default 'pending' check (status in ('pending','approved','declined')),
 decided_by uuid,
 decided_at timestamptz,
 decline_reason text check (length(btrim(decline_reason)) between 1 and 300),
 departed_by uuid,
 departed_at timestamptz,
 returned_by uuid,
 returned_at timestamptz,
 check ((status='pending' and decided_by is null and decided_at is null)
     or (status<>'pending' and decided_by is not null and decided_at is not null)),
 check ((status='declined')=(decline_reason is not null)),
 check ((departed_by is null)=(departed_at is null)),
 check ((returned_by is null)=(returned_at is null)),
 check (departed_at is null or (status='approved' and departed_at>=decided_at)),
 check (returned_at is null or (departed_at is not null and returned_at>=departed_at)),
 foreign key(workspace_id,campus_id,student_id,assignment_id)
  references public.academyos_hostel_assignments(workspace_id,campus_id,student_id,id) on delete cascade
);
create index academyos_hostel_leave_campus_dates on public.academyos_hostel_leave(workspace_id,campus_id,starts_at,id);
create index academyos_hostel_leave_approved_student on public.academyos_hostel_leave(workspace_id,student_id,starts_at)
 where status='approved' and returned_at is null;
create unique index academyos_hostel_leave_single_departure on public.academyos_hostel_leave(workspace_id,student_id)
 where departed_at is not null and returned_at is null;

alter table public.academyos_hostel_leave enable row level security;
revoke all on public.academyos_hostel_leave from public,anon,authenticated,service_role;
grant select,insert,update(status,decided_by,decided_at,decline_reason,departed_by,departed_at,returned_by,returned_at)
 on public.academyos_hostel_leave to service_role;

create function public.academyos_read_hostel_leave(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
 p_view text,p_page integer,p_query text,p_timezone text
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 today date:=(now() at time zone p_timezone)::date;
 night_start timestamptz:=(today+time '20:00') at time zone p_timezone;
 night_end timestamptz:=(today+1+time '06:00') at time zone p_timezone;
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_view is null or p_view not in ('pending','out','tonight','history','students')
  or p_page is null or p_page not between 0 and 10000 or p_query is null or length(p_query)>100 then
  raise exception using errcode='22023',message='Choose a valid hostel leave view.';
 end if;

 if p_view='students' then
  if length(btrim(p_query))<2 then return jsonb_build_object('records','[]'::jsonb); end if;
  return jsonb_build_object('records',(
   select coalesce(jsonb_agg(jsonb_build_object('assignmentId',s.id,'name',s.name,'reference',s.reference,
    'campusName',s.campus_name) order by lower(s.name),s.id),'[]')
   from (
    select a.id,student->>'name' as name,student->>'admissionNo' as reference,campus->>'name' as campus_name
    from public.academyos_hostel_assignments a
    join jsonb_array_elements(school.configuration->'students') student on student->>'id'=a.student_id
    join jsonb_array_elements(school.configuration->'campuses') campus on campus->>'id'=a.campus_id
    where a.workspace_id=p_workspace and a.campus_id=any(assigned) and a.released_at is null
     and (strpos(lower(student->>'name'),lower(btrim(p_query)))>0
       or strpos(lower(student->>'admissionNo'),lower(btrim(p_query)))>0)
     and public.academyos_certificate_campus(school.configuration,a.student_id)->>'id'=a.campus_id
    order by lower(student->>'name'),a.id limit 25
   ) s
  ));
 end if;

 return (
  with scoped as materialized (
   select l.*,departed_at is not null and returned_at is null as away,
    (departed_at is not null and returned_at is null and expected_return_at<=now()) as overdue,
    (
     status='approved' and returned_at is null and
     (case when departed_at is not null then expected_return_at>night_start
       or expected_return_at<=now() or now()>=night_start
      else starts_at<night_end and expected_return_at>greatest(now(),night_start)
       and exists(select 1 from public.academyos_hostel_assignments a where a.id=l.assignment_id and a.released_at is null)
       and exists(select 1 from public.academyos_department_asset_borrowers(school.configuration,l.campus_id,'student','',l.student_id))
      end)
    ) as tonight
   from public.academyos_hostel_leave l
   where l.workspace_id=p_workspace and l.campus_id=any(assigned)
    and (p_view='history' or l.status='pending' or (l.status='approved' and l.returned_at is null))
  ), tonight_students as (
   select distinct on (student_id) id from scoped where tonight
   order by student_id,away desc,starts_at,id
  ), visible as (
   select *,case when p_view='history' then -extract(epoch from starts_at)
    when p_view in ('out','tonight') then extract(epoch from expected_return_at)
    else extract(epoch from starts_at) end as position
   from scoped
   where case p_view when 'pending' then status='pending' when 'out' then away
    when 'tonight' then id in (select t.id from tonight_students t) else true end
   order by position,id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by position,id) as n from visible
  )
  select jsonb_build_object(
   'counts',(select jsonb_build_object('pending',count(*) filter(where status='pending'),
    'out',count(*) filter(where away),'tonight',(select count(*) from tonight_students)) from scoped),
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',campus->>'id','name',campus->>'name') order by campus->>'name',campus->>'id')
    from jsonb_array_elements(school.configuration->'campuses') campus where campus->>'id'=any(assigned)),'[]'),
   'timezone',p_timezone,
   'records',coalesce((select jsonb_agg(jsonb_build_object(
    'id',l.id,'campusId',l.campus_id,'studentName',s.name,'reference',s.reference,
    'startsAt',l.starts_at,'expectedReturnAt',l.expected_return_at,'reason',case when s.name is not null then l.reason end,
    'status',l.status,'declineReason',case when s.name is not null then l.decline_reason end,
    'departedAt',l.departed_at,'returnedAt',l.returned_at,'overdue',l.overdue,
    'canApprove',l.status='pending' and l.expected_return_at>now() and a.released_at is null and s.name is not null,
    'canDepart',l.status='approved' and l.departed_at is null and l.expected_return_at>now()
      and (l.starts_at at time zone p_timezone)::date<=today and a.released_at is null and s.name is not null
   ) order by l.n)
   from numbered l
   join public.academyos_hostel_assignments a on a.id=l.assignment_id
   left join lateral (
    select student->>'name' as name,nullif(student->>'admissionNo','') as reference
    from jsonb_array_elements(school.configuration->'students') student
    where student->>'id'=l.student_id
     and public.academyos_certificate_campus(school.configuration,l.student_id)->>'id'=l.campus_id
    limit 1
   ) s on true where l.n<=20),'[]'),
   'hasMore',exists(select 1 from numbered where n>20)
  )
 );
end;
$$;

create function public.academyos_write_hostel_leave(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_timezone text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 assignment public.academyos_hostel_assignments;
 leave_record public.academyos_hostel_leave;
 reason_value text:=p_values->>'reason';
 starts_local timestamp;
 ends_local timestamp;
 starts timestamptz;
 ends timestamptz;
 action_time timestamptz;
 decision text;
begin
 if p_id is null or p_action is null or p_action not in ('request','approve','decline','depart','return') then
  raise exception using errcode='22023',message='Choose a valid hostel leave action.';
 end if;

 if p_action='request' then
  select * into assignment from public.academyos_hostel_assignments a
  where a.id=(p_values->>'assignmentId')::uuid and a.workspace_id=p_workspace and a.campus_id=any(assigned)
   and a.released_at is null for share;
  if not found or not exists(
   select 1 from public.academyos_department_asset_borrowers(school.configuration,assignment.campus_id,'student','',assignment.student_id)
  ) then
   raise exception using errcode='42501',message='Choose a student with an active bed assignment at this campus.';
  end if;
  starts_local:=(p_values->>'startsAt')::timestamp;
  ends_local:=(p_values->>'expectedReturnAt')::timestamp;
  starts:=starts_local at time zone p_timezone;
  ends:=ends_local at time zone p_timezone;
  if reason_value is null or length(btrim(reason_value)) not between 1 and 300
   or starts is null or ends is null or not isfinite(starts) or not isfinite(ends)
   or starts>=ends or (starts at time zone p_timezone)<>starts_local or (ends at time zone p_timezone)<>ends_local then
   raise exception using errcode='22023',message='Enter a reason and a valid return time after departure.';
  end if;
  if exists(
   select 1 from public.academyos_hostel_leave l where l.id=p_id and l.workspace_id=p_workspace
    and l.assignment_id=assignment.id and l.reason=reason_value and l.starts_at=starts
    and l.expected_return_at=ends and l.requested_by=p_actor
  ) then return; end if;
  if ends<=now() then raise exception using errcode='22023',message='Choose an expected return time in the future.'; end if;
  insert into public.academyos_hostel_leave(id,workspace_id,campus_id,student_id,assignment_id,reason,starts_at,expected_return_at,requested_by)
  values(p_id,p_workspace,assignment.campus_id,assignment.student_id,assignment.id,reason_value,starts,ends,p_actor)
  on conflict(id) do nothing;
  if found or exists(
   select 1 from public.academyos_hostel_leave l where l.id=p_id and l.workspace_id=p_workspace
    and l.assignment_id=assignment.id and l.reason=reason_value and l.starts_at=starts
    and l.expected_return_at=ends and l.requested_by=p_actor
  ) then return; end if;
  raise exception using errcode='40001',message='This request changed. Refresh the leave register.';
 end if;

 select * into leave_record from public.academyos_hostel_leave l
 where l.id=p_id and l.workspace_id=p_workspace and l.campus_id=any(assigned) for update;
 if not found then raise exception using errcode='42501',message='Choose a leave request at an assigned campus.'; end if;

 if p_action in ('approve','decline') then
  decision:=case p_action when 'approve' then 'approved' else 'declined' end;
  if leave_record.status=decision and leave_record.decided_by=p_actor
   and leave_record.decline_reason is not distinct from reason_value then return; end if;
  if leave_record.status<>'pending' then
   raise exception using errcode='40001',message='This request has already been reviewed. Refresh the leave register.';
  end if;
  if p_action='decline' then
   if reason_value is null or length(btrim(reason_value)) not between 1 and 300 then
    raise exception using errcode='22023',message='Enter a reason for declining this request.';
   end if;
   update public.academyos_hostel_leave set status='declined',decided_by=p_actor,
    decided_at=clock_timestamp(),decline_reason=reason_value where id=p_id;
   return;
  end if;
 elsif p_action='return' then
  if leave_record.returned_at is not null and leave_record.returned_by=p_actor then return; end if;
  if leave_record.departed_at is null or leave_record.returned_at is not null then
   raise exception using errcode='40001',message='Only students currently away can be marked returned.';
  end if;
  update public.academyos_hostel_leave set returned_by=p_actor,returned_at=clock_timestamp() where id=p_id;
  return;
 elsif leave_record.departed_at is not null and leave_record.departed_by=p_actor then return;
 end if;

 -- Coordinate approval and departure across wardens and campuses for the same student.
 perform pg_advisory_xact_lock(hashtextextended('academyos:hostel-leave:'||p_workspace::text||':'||leave_record.student_id,0));
 perform 1 from public.academyos_hostel_assignments a where a.id=leave_record.assignment_id and a.released_at is null for share;
 if not found or not exists(
  select 1 from public.academyos_department_asset_borrowers(school.configuration,leave_record.campus_id,'student','',leave_record.student_id)
 ) then
  raise exception using errcode='40001',message='This student no longer has an active bed assignment at this campus.';
 end if;
 action_time:=clock_timestamp();
 if leave_record.expected_return_at<=action_time then
  raise exception using errcode='40001',message='The planned return time has already passed.';
 end if;

 if p_action='approve' then
  if exists(
   select 1 from public.academyos_hostel_leave l
   where l.workspace_id=p_workspace and l.student_id=leave_record.student_id and l.id<>p_id
    and l.status='approved' and l.returned_at is null and l.starts_at<leave_record.expected_return_at and l.expected_return_at>leave_record.starts_at
  ) then raise exception using errcode='40001',message='This student already has approved leave during that time.'; end if;
  update public.academyos_hostel_leave set status='approved',decided_by=p_actor,decided_at=action_time where id=p_id;
  return;
 end if;

 if leave_record.status<>'approved' or leave_record.departed_at is not null
  or (leave_record.starts_at at time zone p_timezone)::date>(action_time at time zone p_timezone)::date then
  raise exception using errcode='40001',message='Record departure for approved leave on or after its scheduled day.';
 end if;
 if exists(select 1 from public.academyos_hostel_leave l where l.workspace_id=p_workspace and l.student_id=leave_record.student_id
  and l.departed_at is not null and l.returned_at is null) then
  raise exception using errcode='40001',message='This student already has an open departure. Record their return first.';
 end if;
 update public.academyos_hostel_leave set departed_by=p_actor,departed_at=action_time where id=p_id;
end;
$$;

revoke all on function public.academyos_read_hostel_leave(uuid,integer,uuid,text,text,text,integer,text,text),
 public.academyos_write_hostel_leave(uuid,integer,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_hostel_leave(uuid,integer,uuid,text,text,text,integer,text,text),
 public.academyos_write_hostel_leave(uuid,integer,uuid,text,text,uuid,text,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
