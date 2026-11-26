begin;

create table public.academyos_approval_routes (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 workflow text not null check (workflow in ('certificate','report')),
 reviewer text not null check (reviewer in ('Principal','Director')),
 revision integer not null default 1 check (revision>0),
 primary key (workspace_id,campus_id,workflow)
);
create table public.academyos_approval_events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null,
 workflow text not null check (workflow in ('certificate','report')),
 target_id uuid,
 action text not null check (action in ('approve','decline','publish','return','withdraw','route')),
 title text not null,
 subject text not null,
 actor_id uuid references auth.users(id) on delete set null,
 actor_role text not null check (actor_role in ('Principal','Director','School Admin')),
 actor_name text,
 note text,
 occurred_at timestamptz not null default now()
);
create index academyos_approval_events_school on public.academyos_approval_events(workspace_id,occurred_at desc,id desc);
create index academyos_approval_events_campus on public.academyos_approval_events(workspace_id,campus_id,occurred_at desc,id desc);
alter table public.academyos_approval_routes enable row level security;
alter table public.academyos_approval_events enable row level security;
revoke all on public.academyos_approval_routes,public.academyos_approval_events from public,anon,authenticated;
grant select,insert,update on public.academyos_approval_routes to service_role;
grant select,insert on public.academyos_approval_events to service_role;

alter table public.academyos_certificates add column approver_role text not null default 'Principal'
 check (approver_role in ('Principal','Director'));
alter table public.academyos_report_runs add column publisher_role text not null default 'Principal'
 check (publisher_role in ('Principal','Director'));
alter table public.academyos_report_runs drop constraint academyos_report_runs_status_check;
alter table public.academyos_report_runs add constraint academyos_report_runs_status_check
 check (status in ('draft','published','withdrawn','discarded','returned'));
alter table public.academyos_report_runs add column return_reason text
 check (length(btrim(return_reason)) between 5 and 300),
 add constraint academyos_report_run_return_reason check ((status='returned')=(return_reason is not null));

-- Bring existing decisions into the shared history using the recorded actor and timestamp.
insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note,occurred_at)
select workspace_id,campus_id,'certificate',id,case when status='declined' then 'decline' else 'approve' end,
 case when kind='transfer' then 'Transfer certificate' else 'Bonafide certificate' end,student_label,
 decided_by,'Principal',approver,decision_note,decided_at
from public.academyos_certificates where decided_at is not null;

insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note,occurred_at)
select workspace_id,campus_id,'report',id,'publish',title,class_name,published_by,'Principal',publisher_name,null,published_at
from public.academyos_report_runs where published_at is not null
union all
select workspace_id,campus_id,'report',id,'withdraw',title,class_name,closed_by,'Principal',null,withdrawal_reason,closed_at
from public.academyos_report_runs where status='withdrawn' and closed_at is not null;

create function public.academyos_approval_member(p_workspace uuid,p_config jsonb,p_actor uuid,p_role text,p_member text)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select member.value
 from jsonb_array_elements(p_config->'members') member
 cross join lateral (select exists(
   select 1 from public.academyos_invitations i where i.workspace_id=p_workspace and i.user_id=p_actor
    and i.member_id=p_member and i.email=lower(member.value->>'email') and i.status='accepted'
 )) linked(accepted)
 where p_role in ('Principal','Director') and member.value->>'id'=p_member and member.value->>'status'='Active'
 and ((linked.accepted and member.value->>'role'=p_role) or (
  p_role='Director' and (linked.accepted or exists(select 1 from public.academyos_workspaces where id=p_workspace and owner_id=p_actor))
  and exists(select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]'::jsonb)) assignment
   where assignment.value->>'memberId'=p_member and assignment.value->>'userId'=p_actor::text and assignment.value->'roles' ? p_role)
 ));
$$;

create function public.academyos_approval_campuses(p_config jsonb,p_member text)
returns setof text language sql stable security invoker set search_path=''
as $$
 select campus.value->>'id' from jsonb_array_elements(p_config->'campuses') campus
 where campus.value->>'inChargeId'=p_member or (campus.value->'staffIds') ? p_member;
$$;

create function public.academyos_routed_reviewer(p_workspace uuid,p_campus text,p_workflow text)
returns text language sql stable security invoker set search_path=''
as $$
 select coalesce((select reviewer from public.academyos_approval_routes
  where workspace_id=p_workspace and campus_id=p_campus and workflow=p_workflow),'Principal');
$$;

create function public.academyos_require_approval_actor(
 p_workspace uuid,p_config jsonb,p_actor uuid,p_member text,p_role text,p_campus text,p_workflow text
)
returns text language plpgsql security invoker set search_path=''
as $$
declare actor jsonb;
begin
 actor := public.academyos_approval_member(p_workspace,p_config,p_actor,p_role,p_member);
 if actor is null or p_role is distinct from public.academyos_routed_reviewer(p_workspace,p_campus,p_workflow)
    or not exists(select 1 from jsonb_array_elements(p_config->'campuses') campus where campus.value->>'id'=p_campus)
    or (p_role='Principal' and p_campus not in (select public.academyos_approval_campuses(p_config,p_member))) then
  raise exception using errcode='42501',message='This approval is assigned to a different role or campus.';
 end if;
 return coalesce(nullif(btrim(actor->>'name'),''),p_role);
end;
$$;

create function public.academyos_set_approval_route(
 p_workspace uuid,p_owner uuid,p_campus text,p_workflow text,p_reviewer text,p_revision integer
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 previous public.academyos_approval_routes;
 campus_name text;
begin
 -- Approval decisions hold a shared workspace lock. Changing a route serializes with those decisions.
 select configuration into school from public.academyos_workspaces where id=p_workspace and owner_id=p_owner for update;
 if not found then raise exception using errcode='42501',message='Only School Admin can change approval routing.'; end if;
 select campus.value->>'name' into campus_name from jsonb_array_elements(school->'campuses') campus where campus.value->>'id'=p_campus;
 if campus_name is null or p_workflow is null or p_workflow not in ('certificate','report')
    or p_reviewer is null or p_reviewer not in ('Principal','Director') then
  raise exception using errcode='22023',message='Choose a campus, workflow and approval role.';
 end if;

 select * into previous from public.academyos_approval_routes
  where workspace_id=p_workspace and campus_id=p_campus and workflow=p_workflow;
 if p_reviewer=coalesce(previous.reviewer,'Principal') then return; end if;
 if p_revision is distinct from coalesce(previous.revision,0) then
  raise exception using errcode='40001',message='Approval routing changed. Reload it and try again.';
 end if;
 insert into public.academyos_approval_routes(workspace_id,campus_id,workflow,reviewer)
 values(p_workspace,p_campus,p_workflow,p_reviewer)
 on conflict(workspace_id,campus_id,workflow) do update set reviewer=excluded.reviewer,
 revision=academyos_approval_routes.revision+1;

 insert into public.academyos_approval_events(workspace_id,campus_id,workflow,action,title,subject,actor_id,actor_role,note)
 values(p_workspace,p_campus,p_workflow,'route',case when p_workflow='certificate' then 'Certificate routing' else 'Report card routing' end,
  campus_name,p_owner,'School Admin',coalesce(previous.reviewer,'Principal')||' → '||p_reviewer);
end;
$$;

create function public.academyos_approvals_inbox(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_role text,p_member text,p_tab text,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campus_ids text[];
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_setup_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload approvals.'; end if;
 if public.academyos_approval_member(p_workspace,school,p_actor,p_role,p_member) is null then
  raise exception using errcode='42501',message='An active Principal or Director assignment is required.';
 end if;
 if p_tab is null or p_tab not in ('pending','overdue','history') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid approvals view.';
 end if;
 campus_ids:=array(select public.academyos_approval_campuses(school,p_member));
 if p_tab='history' then
  return (
   with page as (
    select e.*,r.revision as "reportRevision",
     coalesce(r.status='published' and e.action='publish' and public.academyos_routed_reviewer(p_workspace,e.campus_id,'report')=p_role,false) as "canWithdraw",
     coalesce((select c.value->>'name' from jsonb_array_elements(school->'campuses') c where c.value->>'id'=e.campus_id),'Archived campus') as campus
    from public.academyos_approval_events e
    left join public.academyos_report_runs r on e.workflow='report' and r.id=e.target_id and r.workspace_id=p_workspace
    where e.workspace_id=p_workspace and (case when p_role='Director' then e.action='route' or e.actor_role='Director' or (e.action='publish' and r.status='published'
        and public.academyos_routed_reviewer(p_workspace,e.campus_id,'report')='Director'
        and exists(select 1 from jsonb_array_elements(school->'campuses') c where c.value->>'id'=e.campus_id))
     else e.campus_id=any(campus_ids) end)
    order by e.occurred_at desc,e.id desc limit 21 offset p_page*20
   )
   select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.id,'workflow',p.workflow,'targetId',p.target_id,'campus',p.campus,'title',p.title,'subject',p.subject,
    'at',p.occurred_at,'action',p.action,'actorRole',p.actor_role,'actorName',p.actor_name,'note',p.note,
    'canWithdraw',p."canWithdraw",'revision',p."reportRevision") order by p.occurred_at desc,p.id desc)
    from (select * from page limit 20) p),'[]'::jsonb),'hasMore',(select count(*)>20 from page))
  );
 end if;

 return (
  with pending as (
   select c.id,'certificate' as workflow,c.campus_id,c.revision,
    case when c.kind='transfer' then 'Transfer certificate' else 'Bonafide certificate' end as title,
    c.student_label as subject,nullif(c.note,'') as note,greatest(c.finance_at,c.library_at) as ready_at
   from public.academyos_certificates c left join public.academyos_approval_routes route
    on route.workspace_id=c.workspace_id and route.campus_id=c.campus_id and route.workflow='certificate'
   where c.workspace_id=p_workspace and c.status='requested' and c.finance_at is not null and c.library_at is not null
    and coalesce(route.reviewer,'Principal')=p_role and (p_role='Director' or c.campus_id=any(campus_ids))
   union all
   select r.id,'report',r.campus_id,r.revision,r.title,r.class_name,null,r.created_at
   from public.academyos_report_runs r left join public.academyos_approval_routes route
    on route.workspace_id=r.workspace_id and route.campus_id=r.campus_id and route.workflow='report'
   where r.workspace_id=p_workspace and r.status='draft' and coalesce(route.reviewer,'Principal')=p_role
    and (p_role='Director' or r.campus_id=any(campus_ids))
  ), active as (
   select p.*,c.value->>'name' as campus,p.ready_at<=now()-interval '2 days' as overdue
   from pending p join jsonb_array_elements(school->'campuses') c on c.value->>'id'=p.campus_id
  ), page as (
   select * from active where p_tab='pending' or overdue order by ready_at asc,id asc,workflow asc limit 21 offset p_page*20
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object(
   'id',p.id,'workflow',p.workflow,'revision',p.revision,'title',p.title,'subject',p.subject,'note',p.note,
   'campus',p.campus,'at',p.ready_at,'overdue',p.overdue) order by p.ready_at,p.id,p.workflow)
   from (select * from page limit 20) p),'[]'::jsonb),
   'hasMore',(select count(*)>20 from page),'pending',(select count(*) from active),
   'overdue',(select count(*) from active where overdue),'campusMissing',p_role='Principal' and cardinality(campus_ids)=0)
 );
end;
$$;

revoke all on function public.academyos_approval_member(uuid,jsonb,uuid,text,text),
 public.academyos_approval_campuses(jsonb,text),public.academyos_routed_reviewer(uuid,text,text),
 public.academyos_require_approval_actor(uuid,jsonb,uuid,text,text,text,text),
 public.academyos_set_approval_route(uuid,uuid,text,text,text,integer),
 public.academyos_approvals_inbox(uuid,integer,uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.academyos_approval_member(uuid,jsonb,uuid,text,text),
 public.academyos_approval_campuses(jsonb,text),public.academyos_routed_reviewer(uuid,text,text),
 public.academyos_require_approval_actor(uuid,jsonb,uuid,text,text,text,text),
 public.academyos_set_approval_route(uuid,uuid,text,text,text,integer),
 public.academyos_approvals_inbox(uuid,integer,uuid,text,text,text,integer) to service_role;

create or replace function public.academyos_update_certificate(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_role text,p_member text,
 p_action text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 request public.academyos_certificates;
 student jsonb;
 campus jsonb;
 decision_actor text;
 student_id_value text;
 kind_value text := p_values->>'kind';
 note_value text := coalesce(p_values->>'note','');
 today date := (p_values->>'today')::date;
 departure date := (p_values->>'departureOn')::date;
 serial_value integer;
begin
 -- Fee mutations take a shared workspace lock. Clearance and issuance take an
 -- exclusive lock so a new charge or reversal cannot race the no-dues check.
 if p_action in ('clear_finance','issue') then
  select * into school from public.academyos_workspaces
   where id=p_workspace and revision=p_setup_revision for update;
 else
  select * into school from public.academyos_workspaces
   where id=p_workspace and revision=p_setup_revision for share;
 end if;
 if school.id is null then
  raise exception using errcode='40001',message='School setup changed. Reload certificates and try again.';
 end if;

 if p_action='request' then
  if p_role='guardian' then
   select l.student_id into student_id_value from public.academyos_family_links l
    where l.id=(p_values->>'link')::uuid and l.workspace_id=p_workspace and l.user_id=p_actor
     and l.email=p_values->>'email' and l.role='guardian' and l.accepted_at is not null and l.revoked_at is null
     and school.configuration->'brand'->'parentPortal'='true'::jsonb for share;
  elsif p_role='Front office' then
   student_id_value := p_values->>'studentId';
  end if;
  if student_id_value is null then
   raise exception using errcode='22023',message='Choose a student linked to your account.';
  end if;
  if exists(select 1 from public.academyos_certificates c where c.id=p_id and c.workspace_id=p_workspace
    and c.student_id=student_id_value and c.requested_by=p_actor and c.kind=kind_value and c.note=note_value) then return; end if;
  campus := public.academyos_certificate_campus(school.configuration,student_id_value);
  select s.value into student from jsonb_array_elements(school.configuration->'students') s
   where s.value->>'id'=student_id_value;
  if student is null or campus is null or coalesce(btrim(student->>'admissionNo'),'')='' then
   raise exception using errcode='22023',message='The student needs an admission number and a campus assignment before a certificate can be requested.';
  end if;
  insert into public.academyos_certificates (id,workspace_id,student_id,campus_id,student_label,admission_number,kind,note,requested_by)
   values (p_id,p_workspace,student_id_value,campus->>'id',student->>'name',student->>'admissionNo',kind_value,note_value,p_actor)
   on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_certificates c where c.id=p_id and c.workspace_id=p_workspace
    and c.student_id=student_id_value and c.requested_by=p_actor and c.kind=kind_value and c.note=note_value) then
   raise exception using errcode='40001',message='The certificate request ID is already in use. Start a new request.';
  end if;
  return;
 end if;

 select * into request from public.academyos_certificates where id=p_id and workspace_id=p_workspace for update;
 if request.id is null or request.revision<>p_revision then
  raise exception using errcode='40001',message='This certificate request changed. Reload the register and try again.';
 end if;
 if p_action in ('approve','decline') then
  decision_actor:=public.academyos_require_approval_actor(p_workspace,school.configuration,p_actor,p_member,p_role,request.campus_id,'certificate');
 end if;

 if (p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null)
  or (p_action='issue' and p_role='Front office' and request.status='approved') then
  if exists(select 1 from public.academyos_fee_charges c where c.workspace_id=p_workspace and c.student_id=request.student_id
    and c.amount>(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r
      where r.charge_id=c.id and r.reversed_at is null)) then
   raise exception using errcode='22023',message='There is an outstanding fee balance. Ask Finance to clear the balance before continuing.';
  end if;
 end if;

 if p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null then
  update public.academyos_certificates set finance_at=now(),finance_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action='clear_library' and p_role='Library' and request.status='requested' and request.library_at is null then
  update public.academyos_certificates set library_at=now(),library_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action in ('approve','decline') and decision_actor is not null and request.status='requested'
   and request.finance_at is not null and request.library_at is not null then
  if (public.academyos_certificate_campus(school.configuration,request.student_id)->>'id') is distinct from request.campus_id then
   raise exception using errcode='22023',message='The student’s campus changed. Ask Front Office to start a new request.';
  end if;
  if p_action='decline' and length(btrim(note_value))<5 then
   raise exception using errcode='22023',message='Enter a brief reason for declining the request.';
  end if;
  update public.academyos_certificates set status=case when p_action='approve' then 'approved' else 'declined' end,
   decided_at=now(),decided_by=p_actor,approver=decision_actor,approver_role=p_role,decision_note=nullif(note_value,''),revision=revision+1
   where id=p_id;
  insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note)
  values(p_workspace,request.campus_id,'certificate',p_id,p_action,
   case when request.kind='transfer' then 'Transfer certificate' else 'Bonafide certificate' end,request.student_label,
   p_actor,p_role,decision_actor,nullif(note_value,''));
 elsif p_action='cancel' and p_role='Front office' and request.status in ('requested','approved') then
  update public.academyos_certificates set status='cancelled',cancelled_by=p_actor,cancelled_at=now(),revision=revision+1 where id=p_id;
 elsif p_action='issue' and p_role='Front office' and request.status='approved' then
  if today is null or (request.kind='transfer' and (departure is null or departure>today)) then
   raise exception using errcode='22023',message='Enter a leaving date on or before today.';
  end if;
  campus := public.academyos_certificate_campus(school.configuration,request.student_id);
  select s.value into student from jsonb_array_elements(school.configuration->'students') s
   where s.value->>'id'=request.student_id;
  if student is null or campus->>'id' is distinct from request.campus_id
     or coalesce(btrim(student->>'admissionNo'),'')='' then
   raise exception using errcode='22023',message='The student’s roster or campus changed. Start a new request with the current details.';
  end if;
  select coalesce(max(c.serial),0)+1 into serial_value from public.academyos_certificates c where c.workspace_id=p_workspace;
  update public.academyos_certificates set status='issued',serial=serial_value,issued_on=today,issued_by=p_actor,
   departure_on=case when request.kind='transfer' then departure end,revision=revision+1,
   document=jsonb_build_object('school',school.school_name,'campus',campus->>'name','name',student->>'name',
    'grade',student->>'grade','admissionNo',student->>'admissionNo','schoolYear',school.configuration->'academic'->>'name')
   where id=p_id;
 else
  raise exception using errcode='22023',message='This action is unavailable at the current stage.';
 end if;
end;
$$;

create or replace function public.academyos_update_report_run(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_role text,p_member text,
 p_action text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 batch public.academyos_report_runs;
 cls jsonb;
 campus jsonb;
 decision_actor text;
 title_value text := btrim(p_values->>'title');
 class_value text := p_values->>'classId';
 academic_start date;
 academic_end date;
 chosen uuid[];
 roster text[];
 rows_inserted integer;
begin
 select * into school from public.academyos_workspaces
 where id=p_workspace and revision=p_setup_revision for share;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload report cards and try again.';
 end if;
 academic_start := (school.configuration->'academic'->>'start')::date;
 academic_end := (school.configuration->'academic'->>'end')::date;

 if p_action='draft' and p_role='Examinations' and p_revision=0 then
  if jsonb_typeof(p_values->'windowIds') is distinct from 'array' or jsonb_array_length(p_values->'windowIds') not between 1 and 16 then
   raise exception using errcode='22023',message='Select between one and sixteen submitted marks windows.';
  end if;
  select array_agg(distinct w.value::uuid order by w.value::uuid) into chosen
   from jsonb_array_elements_text(p_values->'windowIds') w;
  if cardinality(chosen)<>jsonb_array_length(p_values->'windowIds') then
   raise exception using errcode='22023',message='Select each marks window once.';
  end if;

  if exists(select 1 from public.academyos_report_runs r where r.id=p_id and r.workspace_id=p_workspace and r.class_id=class_value
    and r.title=title_value and r.created_by=p_actor and r.window_ids=chosen and r.year_start=academic_start) then return; end if;
  select c.value into cls from jsonb_array_elements(school.configuration->'classes') c where c.value->>'id'=class_value;
  select c.value into campus from jsonb_array_elements(school.configuration->'campuses') c where c.value->>'id'=cls->>'campusId';
  if campus is null or academic_start is null or academic_end is null or academic_end<academic_start then
   raise exception using errcode='22023',message='Choose a class assigned to a campus and an active academic year.';
  end if;
  select array(select student_id from public.academyos_marks_roster(school.configuration,class_value) order by student_id) into roster;
  if cardinality(roster) not between 1 and 1000 then
   raise exception using errcode='22023',message='Choose a class with students on the current roster.';
  end if;
  if (select count(*) from public.academyos_marks_windows w where w.id=any(chosen)
    and w.workspace_id=p_workspace and w.class_id=class_value and w.submitted_at is not null
    and w.opens_on>=academic_start and w.closes_on<=academic_end)<>cardinality(chosen) then
   raise exception using errcode='22023',message='Choose submitted marks windows from this class and academic year.';
  end if;
  if exists(
   select 1 from unnest(roster) s(student_id) cross join unnest(chosen) w(window_id)
   left join public.academyos_marks_entries e on e.window_id=w.window_id and e.student_id=s.student_id and e.included_in_submission
   where e.student_id is null
  ) then
   raise exception using errcode='22023',message='A selected marks window is missing submitted marks for a student on the current roster.';
  end if;

  insert into public.academyos_report_runs (
   id,workspace_id,class_id,campus_id,school_name,class_name,campus_name,title,academic_year,year_start,year_end,window_ids,student_count,created_by
  ) values(p_id,p_workspace,class_value,campus->>'id',school.school_name,btrim(concat_ws(' ',cls->>'grade',cls->>'section')),
    campus->>'name',title_value,school.configuration->'academic'->>'name',academic_start,academic_end,chosen,cardinality(roster),p_actor)
  on conflict(id) do nothing;
  if not found then
   if exists(select 1 from public.academyos_report_runs r where r.id=p_id and r.workspace_id=p_workspace and r.class_id=class_value
    and r.title=title_value and r.created_by=p_actor and r.window_ids=chosen and r.year_start=academic_start) then return; end if;
   raise exception using errcode='40001',message='This draft ID is already in use. Start a new draft.';
  end if;
  -- Preserve the results as submitted and keep internal teacher remarks private.
  insert into public.academyos_report_cards(run_id,student_id,student_name,admission_number,marks)
  select p_id,s.value->>'id',s.value->>'name',s.value->>'admissionNo',
   jsonb_agg(jsonb_build_object('subject',w.subject,'assessment',w.title,'maxScore',w.max_score,'kind',e.kind,'score',e.score)
    order by w.subject,w.opens_on,w.title,w.id)
  from jsonb_array_elements(school.configuration->'students') s
  join public.academyos_marks_entries e on e.student_id=s.value->>'id' and e.included_in_submission and e.window_id=any(chosen)
  join public.academyos_marks_windows w on w.id=e.window_id
  where (s.value->>'id')=any(roster)
  group by s.value;
  get diagnostics rows_inserted = row_count;
  if rows_inserted<>cardinality(roster) then
   raise exception using errcode='40001',message='The roster changed during preparation. Reload report cards and try again.';
  end if;
  return;
 end if;

 select * into batch from public.academyos_report_runs where id=p_id and workspace_id=p_workspace for update;
 if not found or batch.revision<>p_revision then
  raise exception using errcode='40001',message='This report changed. Reload it and try again.';
 end if;

 if p_action in ('publish','return','withdraw') then
  decision_actor:=public.academyos_require_approval_actor(p_workspace,school.configuration,p_actor,p_member,p_role,batch.campus_id,'report');
 end if;
 if p_action='publish' and decision_actor is not null and batch.status='draft' then
  select c.value into cls from jsonb_array_elements(school.configuration->'classes') c where c.value->>'id'=batch.class_id;
  if cls->>'campusId' is distinct from batch.campus_id or academic_start is distinct from batch.year_start or academic_end is distinct from batch.year_end
     or btrim(concat_ws(' ',cls->>'grade',cls->>'section'))<>batch.class_name then
   raise exception using errcode='40001',message='The class or academic year changed. Ask Examinations to prepare a new draft.';
  end if;
  if exists(
   with live as (
    select s.value->>'id' as student_id,s.value->>'name' as name,s.value->>'admissionNo' as admission_number
    from public.academyos_marks_roster(school.configuration,batch.class_id) roster
    join jsonb_array_elements(school.configuration->'students') s on s.value->>'id'=roster.student_id
   ), snapshot as (
    select student_id,student_name,admission_number from public.academyos_report_cards where run_id=p_id
   )
   select 1 from live full join snapshot using (student_id)
   where live.name is distinct from snapshot.student_name or live.admission_number is distinct from snapshot.admission_number
  ) then
   raise exception using errcode='40001',message='The class roster changed. Ask Examinations to prepare a new draft.';
  end if;
  update public.academyos_report_runs set status='published',published_at=now(),published_on=(p_values->>'today')::date,
   published_by=p_actor,publisher_name=decision_actor,publisher_role=p_role,revision=revision+1 where id=p_id;
 elsif p_action='discard' and p_role='Examinations' and batch.status='draft' then
  update public.academyos_report_runs set status='discarded',closed_at=now(),closed_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action='return' and decision_actor is not null and batch.status='draft' then
  if coalesce(length(btrim(p_values->>'reason')),0)<5 then
   raise exception using errcode='22023',message='Explain what Examinations needs to change.';
  end if;
  update public.academyos_report_runs set status='returned',closed_at=now(),closed_by=p_actor,
   return_reason=btrim(p_values->>'reason'),revision=revision+1 where id=p_id;
 elsif p_action='withdraw' and decision_actor is not null and batch.status='published' then
  update public.academyos_report_runs set status='withdrawn',closed_at=now(),closed_by=p_actor,
   withdrawal_reason=btrim(p_values->>'reason'),revision=revision+1 where id=p_id;
 else
  raise exception using errcode='22023',message='This action is unavailable for this report.';
 end if;
 if decision_actor is not null then
  insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note)
  values(p_workspace,batch.campus_id,'report',p_id,p_action,batch.title,batch.class_name,p_actor,p_role,decision_actor,
   case when p_action in ('return','withdraw') then btrim(p_values->>'reason') end);
 end if;
end;
$$;

create or replace function public.academyos_family_report_cards(p_link uuid,p_user uuid,p_email text,p_revision integer,p_report uuid,p_page integer)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with eligible as (
  select l.workspace_id,l.student_id
  from public.academyos_family_links l
  join public.academyos_workspaces s on s.id=l.workspace_id and s.revision=p_revision
  where l.id=p_link and l.user_id=p_user and l.email=p_email and l.accepted_at is not null and l.revoked_at is null
   and exists(select 1 from jsonb_array_elements(s.configuration->'students') student where student.value->>'id'=l.student_id)
   and ((l.role='guardian' and s.configuration->'brand'->'parentPortal'='true'::jsonb) or
        (l.role='student' and s.configuration->'brand'->'studentPortal'='true'::jsonb))
 ), reports as (
  select r.id,r.title,r.class_name,r.campus_name,r.school_name,r.published_on,r.academic_year,r.publisher_name,r.publisher_role,r.published_at,
   case when p_report is not null then jsonb_build_object('studentName',c.student_name,'admissionNumber',c.admission_number,'marks',c.marks) end as card
  from eligible l join public.academyos_report_runs r on r.workspace_id=l.workspace_id and r.status='published'
  join public.academyos_report_cards c on c.run_id=r.id and c.student_id=l.student_id
  where p_report is null or r.id=p_report
  order by r.published_at desc,r.id desc limit 21 offset p_page*20
 )
 select jsonb_build_object('reports',coalesce((select jsonb_agg(to_jsonb(page)-'published_at' order by page.published_at desc,page.id desc) from (select * from reports limit 20) page),'[]'::jsonb),
  'hasMore',(select count(*)>20 from reports))
 where exists(select 1 from eligible);
$$;

commit;
