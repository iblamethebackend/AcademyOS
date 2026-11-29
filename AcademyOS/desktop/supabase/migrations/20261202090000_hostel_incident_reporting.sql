begin;

create table public.academyos_hostel_incidents (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
 occurred_at timestamptz not null check (isfinite(occurred_at)),
 title text not null check (length(btrim(title)) between 1 and 120 and title ~ '[^[:space:]]'),
 details text not null check (length(btrim(details)) between 1 and 2000 and details ~ '[^[:space:]]'),
 reported_by uuid not null,
 reported_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);
create index academyos_hostel_incidents_campus_time
 on public.academyos_hostel_incidents(workspace_id,campus_id,occurred_at desc,id);

create table public.academyos_hostel_incident_boarders (
 workspace_id uuid not null,
 campus_id text not null,
 incident_id uuid not null,
 student_id text not null,
 assignment_id uuid not null,
 student_name text not null,
 reference text,
 primary key(workspace_id,campus_id,incident_id,student_id),
 foreign key(workspace_id,campus_id,incident_id)
  references public.academyos_hostel_incidents(workspace_id,campus_id,id) on delete cascade,
 foreign key(workspace_id,campus_id,student_id,assignment_id)
  references public.academyos_hostel_assignments(workspace_id,campus_id,student_id,id)
);
create index academyos_hostel_incident_boarders_assignment
 on public.academyos_hostel_incident_boarders(workspace_id,campus_id,student_id,assignment_id);

create table public.academyos_hostel_incident_followups (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 incident_id uuid not null,
 task text not null check (length(btrim(task)) between 1 and 500 and task ~ '[^[:space:]]'),
 due_on date not null check (due_on between date '0001-01-01' and date '9999-12-31'),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 completed_by uuid,
 completed_at timestamptz,
 outcome text check (length(btrim(outcome)) between 1 and 1000 and outcome ~ '[^[:space:]]'),
 check ((completed_at is null and completed_by is null and outcome is null)
     or (completed_at is not null and completed_by is not null and outcome is not null)),
 foreign key(workspace_id,campus_id,incident_id)
  references public.academyos_hostel_incidents(workspace_id,campus_id,id) on delete cascade
);
create index academyos_hostel_incident_followups_incident
 on public.academyos_hostel_incident_followups(workspace_id,campus_id,incident_id,due_on,id);

alter table public.academyos_hostel_incidents enable row level security;
alter table public.academyos_hostel_incident_boarders enable row level security;
alter table public.academyos_hostel_incident_followups enable row level security;
revoke all on public.academyos_hostel_incidents,public.academyos_hostel_incident_boarders,
 public.academyos_hostel_incident_followups from public,anon,authenticated,service_role;
grant select,insert on public.academyos_hostel_incidents,public.academyos_hostel_incident_boarders,
 public.academyos_hostel_incident_followups to service_role;
grant update(completed_by,completed_at,outcome) on public.academyos_hostel_incident_followups to service_role;

create function public.academyos_read_hostel_incidents(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
 p_incident uuid,p_view text,p_page integer,p_timezone text
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 today date:=(now() at time zone p_timezone)::date;
 report public.academyos_hostel_incidents;
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_view is null or p_view not in ('all','pending') or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid incident view.';
 end if;

 if p_incident is not null then
  select * into report from public.academyos_hostel_incidents i
  where i.workspace_id=p_workspace and i.campus_id=any(assigned) and i.id=p_incident;
  if not found then raise exception using errcode='42501',message='Choose an incident at an assigned campus.'; end if;

  return jsonb_build_object('id',report.id,'campusId',report.campus_id,'title',report.title,
   'occurredAt',report.occurred_at,'details',report.details,'today',today,'timezone',p_timezone,
   'boarders',(select coalesce(jsonb_agg(jsonb_build_object('id',b.student_id,'name',b.student_name,'reference',b.reference)
    order by lower(b.student_name),b.student_id),'[]') from public.academyos_hostel_incident_boarders b
    where b.workspace_id=p_workspace and b.campus_id=report.campus_id and b.incident_id=report.id),
   'followups',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'task',f.task,'dueOn',f.due_on,
    'completedAt',f.completed_at,'outcome',f.outcome) order by f.completed_at is not null,f.due_on,f.id),'[]')
    from public.academyos_hostel_incident_followups f
    where f.workspace_id=p_workspace and f.campus_id=report.campus_id and f.incident_id=report.id)
  );
 end if;

 return (
  with pending as (
   select f.incident_id,count(*) as open_count,count(*) filter(where f.due_on<today) as overdue_count,
    min(f.due_on) as next_due
   from public.academyos_hostel_incident_followups f
   where f.workspace_id=p_workspace and f.campus_id=any(assigned) and f.completed_at is null
   group by f.incident_id
  ), visible as materialized (
   select i.id,i.campus_id,i.title,i.occurred_at,p.open_count,p.overdue_count,p.next_due
   from public.academyos_hostel_incidents i left join pending p on p.incident_id=i.id
   where i.workspace_id=p_workspace and i.campus_id=any(assigned) and (p_view='all' or p.incident_id is not null)
   order by case when p_view='pending' then p.next_due end,i.occurred_at desc,i.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *, row_number() over(order by case when p_view='pending' then next_due end,occurred_at desc,id) as n
   from visible
  )
  select jsonb_build_object(
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
    from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),'[]'),
   'timezone',p_timezone,
   'pendingCount',(select count(*) from pending),
   'records',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'campusId',i.campus_id,'title',i.title,
    'occurredAt',i.occurred_at,'openCount',coalesce(i.open_count,0),'overdueCount',coalesce(i.overdue_count,0),
    'nextDue',i.next_due) order by i.n) from numbered i where i.n<=20),'[]'),
   'hasMore',exists(select 1 from numbered where n>20)
  )
 );
end;
$$;

create function public.academyos_write_hostel_incident(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,
 p_id uuid,p_incident uuid,p_timezone text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 campus text:=p_values->>'campusId';
 report public.academyos_hostel_incidents;
 followup public.academyos_hostel_incident_followups;
 assignment_ids uuid[];
 boarders jsonb;
 occurred_at_value timestamptz;
 title_value text:=p_values->>'title';
 details_value text:=p_values->>'details';
 task_value text:=p_values->>'task';
 due_date date;
 outcome_value text:=p_values->>'outcome';
begin
 if p_id is null or p_action is null or p_action not in ('report','add_followup','complete_followup')
  or ((p_action='report')<>(p_incident is null)) then
  raise exception using errcode='22023',message='Choose a valid incident action.';
 end if;

 if p_action='report' then
  if campus is null or not (campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if title_value is null or length(btrim(title_value)) not between 1 and 120 or title_value !~ '[^[:space:]]'
   or details_value is null or length(btrim(details_value)) not between 1 and 2000 or details_value !~ '[^[:space:]]'
   or coalesce(p_values->>'occurredAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$'
   or jsonb_typeof(p_values->'assignmentIds') is distinct from 'array' then
   raise exception using errcode='22023',message='Enter the incident time, title, details and boarders.';
  end if;
  occurred_at_value:=(p_values->>'occurredAt')::timestamp at time zone p_timezone;
  if occurred_at_value>now() then
   raise exception using errcode='22023',message='Choose an incident time that has already passed.';
  end if;
  if jsonb_array_length(p_values->'assignmentIds') not between 1 and 20 then
   raise exception using errcode='22023',message='Choose between 1 and 20 boarders involved.';
  end if;
  select array_agg(distinct a::uuid order by a::uuid) into assignment_ids
  from jsonb_array_elements_text(p_values->'assignmentIds') a;
  if cardinality(assignment_ids)<>jsonb_array_length(p_values->'assignmentIds') or array_position(assignment_ids,null) is not null then
   raise exception using errcode='22023',message='Choose each boarder once.';
  end if;

  -- A report ID is stable across retries. An identical replay also works after a bed is released.
  insert into public.academyos_hostel_incidents(id,workspace_id,campus_id,occurred_at,title,details,reported_by)
  values(p_id,p_workspace,campus,occurred_at_value,title_value,details_value,p_actor) on conflict(id) do nothing;
  if not found then
   if exists(select 1 from public.academyos_hostel_incidents i
     where i.id=p_id and i.workspace_id=p_workspace and i.campus_id=campus and i.reported_by=p_actor
      and i.occurred_at=occurred_at_value and i.title=title_value and i.details=details_value)
    and (select array_agg(b.assignment_id order by b.assignment_id) from public.academyos_hostel_incident_boarders b
     where b.workspace_id=p_workspace and b.campus_id=campus and b.incident_id=p_id)=assignment_ids
   then return; end if;
   raise exception using errcode='40001',message='This incident was already recorded. Review the incident list.';
  end if;

  select jsonb_agg(to_jsonb(b)) into boarders from (
   select a.id as assignment_id,a.student_id,student->>'name' as student_name,nullif(student->>'admissionNo','') as reference
   from public.academyos_hostel_assignments a
   join jsonb_array_elements(school.configuration->'students') student on student->>'id'=a.student_id
   where a.workspace_id=p_workspace and a.campus_id=campus and a.id=any(assignment_ids)
    and a.released_at is null and nullif(btrim(student->>'name'),'') is not null
    and public.academyos_certificate_campus(school.configuration,a.student_id)->>'id'=campus
   order by a.id for share of a
  ) b;
  if coalesce(jsonb_array_length(boarders),0)<>cardinality(assignment_ids) then
   raise exception using errcode='42501',message='Choose boarders with active bed assignments at this campus.';
  end if;
  insert into public.academyos_hostel_incident_boarders(workspace_id,campus_id,incident_id,student_id,assignment_id,student_name,reference)
  select p_workspace,campus,p_id,b.student_id,b.assignment_id,b.student_name,b.reference
  from jsonb_to_recordset(boarders) b(student_id text,assignment_id uuid,student_name text,reference text);
  return;
 end if;

 select * into report from public.academyos_hostel_incidents i
 where i.id=p_incident and i.workspace_id=p_workspace and i.campus_id=any(assigned);
 if not found then raise exception using errcode='42501',message='Choose an incident at an assigned campus.'; end if;

 if p_action='add_followup' then
  if task_value is null or length(btrim(task_value)) not between 1 and 500 or task_value !~ '[^[:space:]]'
   or coalesce(p_values->>'dueOn','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
   raise exception using errcode='22023',message='Enter a follow-up task and due date.';
  end if;
  due_date:=(p_values->>'dueOn')::date;
  if due_date<(report.occurred_at at time zone p_timezone)::date then
   raise exception using errcode='22023',message='The due date must be on or after the incident date.';
  end if;

  insert into public.academyos_hostel_incident_followups(id,workspace_id,campus_id,incident_id,task,due_on,created_by)
  values(p_id,p_workspace,report.campus_id,report.id,task_value,due_date,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_hostel_incident_followups f
   where f.id=p_id and f.workspace_id=p_workspace and f.campus_id=report.campus_id and f.incident_id=report.id
    and f.created_by=p_actor and f.task=task_value and f.due_on=due_date) then return; end if;
  raise exception using errcode='40001',message='This follow-up was already recorded. Review the incident.';
 end if;

 if outcome_value is null or length(btrim(outcome_value)) not between 1 and 1000 or outcome_value !~ '[^[:space:]]' then
  raise exception using errcode='22023',message='Enter a completion note.';
 end if;
 select * into followup from public.academyos_hostel_incident_followups f
 where f.id=p_id and f.workspace_id=p_workspace and f.campus_id=report.campus_id and f.incident_id=report.id for update;
 if not found then raise exception using errcode='42501',message='Choose a follow-up for this incident.'; end if;
 if followup.completed_at is not null then
  if followup.completed_by=p_actor and followup.outcome=outcome_value then return; end if;
  raise exception using errcode='40001',message='This follow-up is already complete. Reopen the incident to view the outcome.';
 end if;
 update public.academyos_hostel_incident_followups
 set completed_at=clock_timestamp(),completed_by=p_actor,outcome=outcome_value
 where id=p_id;
end;
$$;

revoke all on function public.academyos_read_hostel_incidents(uuid,integer,uuid,text,text,uuid,text,integer,text),
 public.academyos_write_hostel_incident(uuid,integer,uuid,text,text,uuid,uuid,text,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_hostel_incidents(uuid,integer,uuid,text,text,uuid,text,integer,text),
 public.academyos_write_hostel_incident(uuid,integer,uuid,text,text,uuid,uuid,text,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
