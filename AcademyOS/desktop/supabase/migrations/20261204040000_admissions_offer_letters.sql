begin;

create table public.academyos_admission_offers (
 admission_id uuid primary key references public.academyos_admissions(id) on delete cascade,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 status text not null check (status in ('pending','approved','declined','issued')),
 exception_reason text check (length(btrim(exception_reason)) between 5 and 300),
 requested_at timestamptz,
 requested_by uuid references auth.users(id) on delete set null,
 decided_at timestamptz,
 decided_by uuid references auth.users(id) on delete set null,
 reviewer_role text check (reviewer_role in ('Principal','Director')),
 decision_note text check (length(decision_note)<=300),
 serial bigint check (serial>0),
 issued_on date,
 issued_at timestamptz,
 issued_by uuid references auth.users(id) on delete set null,
 document jsonb,
 revision integer not null default 1 check (revision>0),
 unique (workspace_id,serial),
 check ((status='issued' and serial is not null and issued_on is not null and issued_at is not null and document is not null)
  or (status<>'issued' and serial is null and issued_on is null and issued_at is null and document is null)),
 check (status='issued' or exception_reason is not null),
 check ((exception_reason is not null)=(requested_at is not null)),
 check ((decided_at is not null)=(reviewer_role is not null)),
 check ((decided_at is not null)=(status in ('approved','declined') or (status='issued' and exception_reason is not null)))
);
create index academyos_admission_offer_reviews on public.academyos_admission_offers(workspace_id,requested_at,admission_id)
 where status='pending';
alter table public.academyos_admission_offers enable row level security;
revoke all on public.academyos_admission_offers from public,anon,authenticated;
grant select,insert,update on public.academyos_admission_offers to service_role;

alter table public.academyos_approval_events drop constraint academyos_approval_events_workflow_check;
alter table public.academyos_approval_events add constraint academyos_approval_events_workflow_check
 check (workflow in ('certificate','report','admission_offer'));

create function public.academyos_admission_outcomes_complete(p_admission uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
 select exists(select 1 from public.academyos_admission_appointments
   where admission_id=p_admission and outcome in ('recommended','not_recommended'))
  and not exists(select 1 from public.academyos_admission_appointments where admission_id=p_admission and outcome is null);
$$;

create or replace function public.academyos_require_admission_outcomes()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if not public.academyos_admission_outcomes_complete(new.id) then
  raise exception using errcode='22023',message='Record an outcome for all scheduled appointments and complete at least one interview or entrance test before making an offer.';
 end if;
 if not exists (select 1 from public.academyos_admission_offers
   where admission_id=new.id and workspace_id=new.workspace_id and status='issued') then
  raise exception using errcode='22023',message='Issue an offer letter before moving this application to Offered.';
 end if;
 return new;
end;
$$;

create function public.academyos_lock_reviewed_admission_appointments()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if exists (select 1 from public.academyos_admission_offers where admission_id=new.admission_id and status in ('pending','approved')) then
  raise exception using errcode='40001',message='Appointments are locked while this offer exception is pending or approved.';
 end if;
 return new;
end;
$$;

create trigger academyos_lock_reviewed_admission_appointments
 before insert or update of kind,starts_at,location,outcome,notes on public.academyos_admission_appointments
 for each row execute function public.academyos_lock_reviewed_admission_appointments();

create function public.academyos_save_admission_offer(
 p_workspace uuid,p_setup_revision integer,p_admission uuid,p_revision integer,p_actor uuid,p_member text,
 p_action text,p_timezone text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 application public.academyos_admissions;
 offer public.academyos_admission_offers;
 campus_key text;
 campus_name text;
 reason text:=nullif(btrim(p_values->>'reason'),'');
 issuer text;
 number_value bigint;
 issued_time timestamptz;
 snapshot jsonb;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_setup_revision for update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload admissions and try again.'; end if;
 select * into application from public.academyos_admissions
  where id=p_admission and workspace_id=p_workspace and revision=p_revision for update;
 if not found or application.stage<>'interaction' then
  raise exception using errcode='40001',message='This application changed. Reload admissions and try again.';
 end if;
 if not public.academyos_admission_outcomes_complete(p_admission) then
  raise exception using errcode='22023',message='Complete an interview or test and record all appointment outcomes before preparing an offer.';
 end if;

 select * into offer from public.academyos_admission_offers where admission_id=p_admission and workspace_id=p_workspace for update;
 campus_key:=case when p_action='issue' and offer.status='approved' then offer.campus_id else p_values->>'campusId' end;
 select campus.value->>'name' into campus_name from jsonb_array_elements(school.configuration->'campuses') campus
  where campus.value->>'id'=campus_key;

 if p_action='request_exception' then
  if offer.status in ('pending','approved','issued') then
   raise exception using errcode='40001',message='This offer already has a review or has been issued.';
  end if;
  if campus_name is null or not coalesce(length(reason) between 5 and 300,false) then
   raise exception using errcode='22023',message='Choose a campus and explain the exception in 5 to 300 characters.';
  end if;
  insert into public.academyos_admission_offers(admission_id,workspace_id,campus_id,status,exception_reason,requested_at,requested_by)
  values(p_admission,p_workspace,campus_key,'pending',reason,clock_timestamp(),p_actor)
  on conflict (admission_id) do update set
   campus_id=excluded.campus_id,status='pending',exception_reason=excluded.exception_reason,
   requested_at=excluded.requested_at,requested_by=excluded.requested_by,decided_at=null,decided_by=null,
   reviewer_role=null,decision_note=null,revision=academyos_admission_offers.revision+1;
  update public.academyos_admissions set revision=revision+1 where id=p_admission;
  return;
 end if;

 if p_action is distinct from 'issue' then
  raise exception using errcode='22023',message='Choose an available offer action.';
 end if;
 if offer.status is distinct from 'approved' and (
   offer.admission_id is not null or p_values->>'standard' is distinct from 'true'
   or exists(select 1 from public.academyos_admission_appointments where admission_id=p_admission and outcome='not_recommended')
 ) then
  raise exception using errcode='22023',message='This offer needs Principal or Director approval before it can be issued.';
 end if;
 if campus_name is null then raise exception using errcode='22023',message='Choose an available campus for this offer.'; end if;

 select coalesce(max(serial),0)+1 into number_value from public.academyos_admission_offers where workspace_id=p_workspace;
 select nullif(btrim(m.value->>'name'),'') into issuer from jsonb_array_elements(school.configuration->'members') m
  where m.value->>'id'=p_member;
 issued_time:=clock_timestamp();
 snapshot:=jsonb_build_object(
  'student',application.student_name,'guardian',application.guardian_name,'grade',application.grade,
  'campus',campus_name,'school',coalesce(nullif(school.configuration->'school'->>'name',''),school.school_name),
  'academicYear',coalesce(school.configuration->'academic'->>'name',''),
  'email',coalesce(school.configuration->'school'->>'email',''),'phone',coalesce(school.configuration->'school'->>'phone',''),
  'issuer',coalesce(issuer,'Admissions office')
 );

 insert into public.academyos_admission_offers(admission_id,workspace_id,campus_id,status,serial,issued_on,issued_at,issued_by,document)
 values(p_admission,p_workspace,campus_key,'issued',number_value,timezone(p_timezone,issued_time)::date,issued_time,p_actor,snapshot)
 on conflict (admission_id) do update set status='issued',serial=excluded.serial,issued_on=excluded.issued_on,
  issued_at=excluded.issued_at,issued_by=excluded.issued_by,document=excluded.document,revision=academyos_admission_offers.revision+1;
 update public.academyos_admissions set stage='offered',revision=revision+1 where id=p_admission;
 insert into public.academyos_admission_events(admission_id,revision,stage,actor)
 values(p_admission,p_revision+1,'offered',p_actor);
end;
$$;

create function public.academyos_decide_admission_offer(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_member text,
 p_role text,p_action text,p_note text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 application public.academyos_admissions;
 offer public.academyos_admission_offers;
 actor jsonb;
 note_value text:=nullif(btrim(p_note),'');
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_setup_revision for update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload approvals.'; end if;
 actor:=public.academyos_approval_member(p_workspace,school,p_actor,p_role,p_member);
 if actor is null then raise exception using errcode='42501',message='An active Principal or Director assignment is required.'; end if;

 select * into application from public.academyos_admissions where id=p_id and workspace_id=p_workspace for update;
 if not found or application.stage<>'interaction' then
  raise exception using errcode='40001',message='This application changed. Reload approvals.';
 end if;
 select * into offer from public.academyos_admission_offers
  where admission_id=application.id and workspace_id=p_workspace and status='pending' and revision=p_revision for update;
 if not found then raise exception using errcode='40001',message='This approval changed. Reload approvals.'; end if;
 if offer.requested_by=p_actor or
  not exists(select 1 from jsonb_array_elements(school->'campuses') c where c.value->>'id'=offer.campus_id) or
  (p_role='Principal' and not exists(select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=offer.campus_id)) then
  raise exception using errcode='42501',message='Another reviewer with access to this campus must decide this offer.';
 end if;
 if not coalesce(p_action in ('approve','decline'),false) or length(note_value)>300
  or (p_action='decline' and not coalesce(length(note_value)>=5,false)) then
  raise exception using errcode='22023',message='Choose a decision and enter a reason when declining.';
 end if;

 update public.academyos_admission_offers
 set status=case when p_action='approve' then 'approved' else 'declined' end,decided_at=clock_timestamp(),
  decided_by=p_actor,reviewer_role=p_role,decision_note=note_value,revision=revision+1 where admission_id=p_id;
 insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note)
 values(p_workspace,offer.campus_id,'admission_offer',p_id,p_action,'Admission offer exception',application.student_name||' · '||application.grade,
  p_actor,p_role,coalesce(nullif(btrim(actor->>'name'),''),p_role),note_value);
end;
$$;

create or replace function public.academyos_approvals_inbox(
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
    where e.workspace_id=p_workspace and (case when p_role='Director' then e.action='route' or e.workflow='admission_offer' or e.actor_role='Director' or (e.action='publish' and r.status='published'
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
    case c.kind
     when 'transfer' then 'Transfer certificate'
     when 'character' then 'Character certificate'
     when 'id_card' then 'Student ID card'
     else 'Bonafide certificate'
    end as title,
    c.student_label as subject,nullif(c.note,'') as note,
    case when c.kind='id_card' then c.requested_at else greatest(c.finance_at,c.library_at) end as ready_at
   from public.academyos_certificates c left join public.academyos_approval_routes route
    on route.workspace_id=c.workspace_id and route.campus_id=c.campus_id and route.workflow='certificate'
   where c.workspace_id=p_workspace and c.status='requested'
    and (c.kind='id_card' or (c.finance_at is not null and c.library_at is not null))
    and coalesce(route.reviewer,'Principal')=p_role and (p_role='Director' or c.campus_id=any(campus_ids))
   union all
   select r.id,'report',r.campus_id,r.revision,r.title,r.class_name,null,r.created_at
   from public.academyos_report_runs r left join public.academyos_approval_routes route
    on route.workspace_id=r.workspace_id and route.campus_id=r.campus_id and route.workflow='report'
   where r.workspace_id=p_workspace and r.status='draft' and coalesce(route.reviewer,'Principal')=p_role
    and (p_role='Director' or r.campus_id=any(campus_ids))
   union all
   select o.admission_id,'admission_offer',o.campus_id,o.revision,'Admission offer exception',
    a.student_name||' · '||a.grade,
    case when exists(select 1 from public.academyos_admission_appointments ap
      where ap.admission_id=o.admission_id and ap.outcome='not_recommended')
     then 'Assessment includes a not-recommended outcome. '||o.exception_reason else o.exception_reason end,o.requested_at
   from public.academyos_admission_offers o
   join public.academyos_admissions a on a.id=o.admission_id and a.workspace_id=o.workspace_id
   where o.workspace_id=p_workspace and o.status='pending' and a.stage='interaction'
    and o.requested_by is distinct from p_actor
    and (p_role='Director' or o.campus_id=any(campus_ids))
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

revoke all on function public.academyos_admission_outcomes_complete(uuid),
 public.academyos_lock_reviewed_admission_appointments(),
 public.academyos_save_admission_offer(uuid,integer,uuid,integer,uuid,text,text,text,jsonb),
 public.academyos_decide_admission_offer(uuid,integer,uuid,integer,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.academyos_admission_outcomes_complete(uuid),
 public.academyos_lock_reviewed_admission_appointments(),
 public.academyos_save_admission_offer(uuid,integer,uuid,integer,uuid,text,text,text,jsonb),
 public.academyos_decide_admission_offer(uuid,integer,uuid,integer,uuid,text,text,text,text) to service_role;

notify pgrst,'reload schema';
commit;
