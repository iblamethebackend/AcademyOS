begin;

create table public.academyos_safety_audits (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 kind text not null check(kind in ('fire_drill','cctv','water_tank')),
 location text not null check(length(btrim(location)) between 1 and 120),
 due_on date not null,
 status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
 revision integer not null default 1 check(revision>0),
 completed_on date,
 completed_by uuid references auth.users(id) on delete set null,
 checks jsonb not null default '[]',
 cancellation_reason text check(length(btrim(cancellation_reason)) between 1 and 300),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 check ((status='cancelled')=(cancellation_reason is not null)),
 check ((status='completed')=(completed_on is not null)),
 check (jsonb_typeof(checks)='array' and ((status='completed')=(jsonb_array_length(checks)=3))),
 unique(workspace_id,campus_id,id)
);

create table public.academyos_safety_findings (
 workspace_id uuid not null,
 campus_id text not null,
 audit_id uuid not null,
 check_id text not null,
 finding text not null check(length(btrim(finding)) between 1 and 400),
 corrective_action text not null check(length(btrim(corrective_action)) between 1 and 400),
 due_on date not null,
 resolved_on date,
 resolution text check(length(btrim(resolution)) between 1 and 400),
 resolved_by uuid references auth.users(id) on delete set null,
 check ((resolved_on is not null)=(resolution is not null)),
 primary key(audit_id,check_id),
 foreign key(workspace_id,campus_id,audit_id) references public.academyos_safety_audits(workspace_id,campus_id,id) on delete cascade
);

create index academyos_safety_audit_queue on public.academyos_safety_audits(workspace_id,campus_id,status,due_on,id);
create index academyos_safety_open_findings on public.academyos_safety_findings(workspace_id,campus_id,due_on,audit_id)
 where resolved_on is null;

alter table public.academyos_safety_audits enable row level security;
alter table public.academyos_safety_findings enable row level security;
revoke all on public.academyos_safety_audits,public.academyos_safety_findings from public,anon,authenticated,service_role;
grant select,insert,update(due_on,status,revision,completed_on,completed_by,checks,cancellation_reason,updated_by,updated_at)
 on public.academyos_safety_audits to service_role;
grant select,insert,update(resolved_on,resolution,resolved_by) on public.academyos_safety_findings to service_role;

create function public.academyos_read_safety_audits(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,p_page integer,p_today date
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload safety audits.'; end if;
 if p_view is null or p_view not in ('schedule','followups','history','summary')
    or (p_view='summary')<>(p_member is null) or p_page is null or p_page not between 0 and 10000 or p_today is null then
  raise exception using errcode='22023',message='Choose a valid safety audit view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id),'[]'),
  coalesce(array_agg(c.id),array[]::text[]) into campuses,campus_ids
 from public.academyos_facilities_campuses(school,p_member,case when p_view='summary' then 'summary' else 'facilities' end) c;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object('campusId',c.id,'due',a.due,'upcoming',a.upcoming,
   'openFindings',f.open,'overdueFindings',f.overdue) order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text)
  cross join lateral (
   select count(*) filter(where due_on<=p_today) due,
    count(*) filter(where due_on>p_today and due_on<=p_today+30) upcoming
   from public.academyos_safety_audits
   where workspace_id=p_workspace and campus_id=c.id and status='scheduled'
  ) a cross join lateral (
   select count(*) open,count(*) filter(where due_on<p_today) overdue
   from public.academyos_safety_findings where workspace_id=p_workspace and campus_id=c.id and resolved_on is null
  ) f where p_campus is null or c.id=p_campus;
 else
  with visible as (
   select a.*,
    case p_view when 'schedule' then a.due_on when 'followups' then f.next_due end as sort_due
   from public.academyos_safety_audits a
   left join lateral (
    select min(f.due_on) next_due from public.academyos_safety_findings f
    where f.audit_id=a.id and f.workspace_id=a.workspace_id and f.resolved_on is null
   ) f on p_view='followups'
   where a.workspace_id=p_workspace and a.campus_id=any(campus_ids) and (p_campus is null or a.campus_id=p_campus)
    and ((p_view='schedule' and a.status='scheduled') or (p_view='followups' and f.next_due is not null)
     or (p_view='history' and a.status<>'scheduled'))
   order by sort_due,a.updated_at desc,a.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over (order by sort_due,updated_at desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'campusId',a.campus_id,'kind',a.kind,
   'location',a.location,'dueOn',a.due_on,'status',a.status,'revision',a.revision,'completedOn',a.completed_on,
   'cancellationReason',a.cancellation_reason,'checks',a.checks,'findings',(
    select coalesce(jsonb_agg(jsonb_build_object('checkId',f.check_id,'finding',f.finding,'action',f.corrective_action,
     'dueOn',f.due_on,'resolvedOn',f.resolved_on,'resolution',f.resolution) order by f.due_on,f.check_id),'[]')
    from public.academyos_safety_findings f where f.audit_id=a.id and f.workspace_id=a.workspace_id
   )) order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered a;
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_safety_audit(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_today date
) returns void language plpgsql security invoker set search_path='' as $$
declare
 school jsonb;
 audit public.academyos_safety_audits;
 issue public.academyos_safety_findings;
 campus text;
 expected_revision integer:=(p_values->>'revision')::integer;
 due_value date:=(p_values->>'dueOn')::date;
 note_value text:=btrim(p_values->>'note');
 check_key text:=p_values->>'checkId';
 entries jsonb:=p_values->'checks';
 checklist text[];
 entry jsonb;
 outcome text;
 completed_checks jsonb:='[]';
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload safety audits.'; end if;
 if p_member is null or p_actor is null or p_today is null or p_action is null
    or p_action not in ('schedule','reschedule','cancel','complete','resolve') then
  raise exception using errcode='22023',message='Choose a valid safety audit action.';
 end if;
 if p_action='schedule' then campus:=p_values->>'campusId';
 else
  select * into audit from public.academyos_safety_audits where id=p_id and workspace_id=p_workspace;
  campus:=audit.campus_id;
 end if;
 if campus is null or not exists(select 1 from public.academyos_facilities_campuses(school,p_member,'facilities') c where c.id=campus) then
  raise exception using errcode='42501',message='This safety audit belongs to an unassigned campus.';
 end if;

 if p_action='schedule' then
  insert into public.academyos_safety_audits(id,workspace_id,campus_id,kind,location,due_on,created_by,updated_by)
   values(p_id,p_workspace,campus,p_values->>'kind',p_values->>'location',due_value,p_actor,p_actor) on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_safety_audits a where a.id=p_id and a.workspace_id=p_workspace
   and a.campus_id=campus and a.created_by=p_actor and a.kind=p_values->>'kind' and a.location=p_values->>'location'
   and a.due_on=due_value and a.status='scheduled') then raise unique_violation; end if;
  return;
 end if;

 if p_action='resolve' then
  select * into issue from public.academyos_safety_findings where workspace_id=p_workspace and audit_id=p_id and check_id=check_key;
  if not found then raise exception using errcode='22023',message='Choose an issue from this audit.'; end if;
  if issue.resolved_on is not null and issue.resolution=note_value and issue.resolved_by=p_actor then return; end if;
 end if;
 if audit.revision is distinct from expected_revision then
  raise exception using errcode='40001',message='This safety audit changed. Reload before saving.';
 end if;
 if (p_action='resolve' and (audit.status<>'completed' or issue.resolved_on is not null))
    or (p_action<>'resolve' and audit.status<>'scheduled') then
  raise exception using errcode='40001',message='This safety audit is no longer open for that action.';
 end if;

 if p_action='reschedule' then
  update public.academyos_safety_audits set due_on=due_value where id=p_id and workspace_id=p_workspace;
 elsif p_action='cancel' then
  update public.academyos_safety_audits set status='cancelled',cancellation_reason=note_value where id=p_id and workspace_id=p_workspace;
 elsif p_action='resolve' then
  update public.academyos_safety_findings set resolved_on=p_today,resolution=note_value,resolved_by=p_actor
   where workspace_id=p_workspace and audit_id=p_id and check_id=check_key;
 else
  checklist:=case audit.kind when 'fire_drill' then array['alarm','routes','assembly']
   when 'cctv' then array['coverage','recording','access'] when 'water_tank' then array['condition','leaks','cleaning'] end;
  if jsonb_typeof(entries) is distinct from 'array' then
   raise exception using errcode='22023',message='Record a result for each checklist item.';
  end if;
  if jsonb_array_length(entries)<>cardinality(checklist) then
   raise exception using errcode='22023',message='Record a result for each checklist item.';
  end if;
  foreach check_key in array checklist loop
   select e.value into entry from jsonb_array_elements(entries) e(value) where e.value->>'checkId'=check_key;
   outcome:=entry->>'outcome';
   if outcome is null or outcome not in ('pass','issue','na') then
    raise exception using errcode='22023',message='Record a result for each checklist item.';
   end if;
   completed_checks:=completed_checks||jsonb_build_array(jsonb_build_object('checkId',check_key,'outcome',outcome));
   if outcome='issue' then
    due_value:=(entry->>'dueOn')::date;
    if not coalesce(due_value>=p_today,false) then
     raise exception using errcode='22023',message='Choose a corrective action date on or after today.';
    end if;
    insert into public.academyos_safety_findings(workspace_id,campus_id,audit_id,check_id,finding,corrective_action,due_on)
     values(p_workspace,campus,p_id,check_key,btrim(entry->>'finding'),btrim(entry->>'action'),due_value);
   end if;
  end loop;
  update public.academyos_safety_audits set status='completed',completed_on=p_today,completed_by=p_actor,checks=completed_checks
   where id=p_id and workspace_id=p_workspace;
 end if;
 update public.academyos_safety_audits set revision=revision+1,updated_by=p_actor,updated_at=now()
  where id=p_id and workspace_id=p_workspace;
end;
$$;

revoke execute on function public.academyos_read_safety_audits(uuid,integer,text,text,text,integer,date),
 public.academyos_write_safety_audit(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_safety_audits(uuid,integer,text,text,text,integer,date),
 public.academyos_write_safety_audit(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
