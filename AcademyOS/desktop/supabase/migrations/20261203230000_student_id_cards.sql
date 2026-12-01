begin;

alter table public.academyos_certificates
 drop constraint academyos_certificates_kind_check,
 add constraint academyos_certificates_kind_check check (kind in ('transfer','bonafide','character','id_card')),
 add constraint academyos_student_id_card_state check (
  kind<>'id_card' or (
   class_review is null and finance_at is null and library_at is null
   and (status not in ('approved','declined','issued') or (decided_at is not null and approver is not null))
  )
 );

create index academyos_student_id_card_latest on public.academyos_certificates(workspace_id,student_id,serial desc)
 where kind='id_card' and status='issued';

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
  if kind_value='id_card' and p_role is distinct from 'Front office' then
   raise exception using errcode='42501',message='Only Front Office can request a student ID card.';
  end if;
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
  insert into public.academyos_certificates
   (id,workspace_id,student_id,campus_id,student_label,admission_number,kind,note,requested_by,class_review)
   values (p_id,p_workspace,student_id_value,campus->>'id',student->>'name',student->>'admissionNo',kind_value,note_value,p_actor,
    case when kind_value<>'id_card'
      and nullif(public.academyos_student_leave_class(school.configuration,student_id_value)->>'classTeacherId','') is not null
      then 'pending' end)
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

 if request.class_review='pending' and p_action in ('clear_finance','clear_library','approve','decline','issue') then
  raise exception using errcode='22023',message='The class teacher must approve this request before it can continue.';
 end if;

 if request.kind<>'id_card' and ((p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null)
  or (p_action='issue' and p_role='Front office' and request.status='approved')) then
  if exists(select 1 from public.academyos_fee_charges c where c.workspace_id=p_workspace and c.student_id=request.student_id
    and c.amount>(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r
      where r.charge_id=c.id and r.reversed_at is null)) then
   raise exception using errcode='22023',message='There is an outstanding fee balance. Ask Finance to clear the balance before continuing.';
  end if;
 end if;

 -- No-dues clearance and checkout serialize on the student. Issuance holds an exclusive workspace lock.
 if request.kind in ('transfer','character') and ((p_action='clear_library' and p_role='Library' and request.status='requested' and request.library_at is null)
   or (p_action='issue' and p_role='Front office' and request.status='approved')) then
  perform public.academyos_lock_library_borrower(p_workspace,request.student_id);
  if exists(select 1 from public.academyos_library_loans l where l.workspace_id=p_workspace
    and l.student_id=request.student_id and l.returned_at is null) then
   raise exception using errcode='22023',message='This student has open library loans. Return the books before continuing.';
  end if;
 end if;

 if p_action='clear_finance' and p_role='Finance' and request.kind<>'id_card'
   and request.status='requested' and request.finance_at is null then
  update public.academyos_certificates set finance_at=now(),finance_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action='clear_library' and p_role='Library' and request.kind<>'id_card'
   and request.status='requested' and request.library_at is null then
  update public.academyos_certificates set library_at=now(),library_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action in ('approve','decline') and decision_actor is not null and request.status='requested'
   and (request.kind='id_card' or (request.finance_at is not null and request.library_at is not null)) then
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
   case request.kind
    when 'transfer' then 'Transfer certificate'
    when 'character' then 'Character certificate'
    when 'id_card' then 'Student ID card'
    else 'Bonafide certificate'
   end,request.student_label,
   p_actor,p_role,decision_actor,nullif(note_value,''));
 elsif p_action='cancel' and p_role='Front office' and request.status in ('requested','approved') then
  update public.academyos_certificates set status='cancelled',cancelled_by=p_actor,cancelled_at=now(),revision=revision+1 where id=p_id;
 elsif p_action='issue' and p_role='Front office' and request.status='approved' then
  if request.kind='id_card' and today is null then
   raise exception using errcode='22023',message='Enter a valid issue date.';
  end if;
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

create function public.academyos_read_student_id_card(p_link uuid,p_user uuid,p_email text,p_revision integer)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select jsonb_build_object('card',(
  select jsonb_build_object('serial',c.serial,'issued_on',c.issued_on,'document',c.document)
  from public.academyos_certificates c
  where c.workspace_id=l.workspace_id and c.student_id=l.student_id and c.kind='id_card' and c.status='issued'
  order by c.serial desc limit 1
 ))
 from public.academyos_family_links l
 join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
 where l.id=p_link and l.user_id=p_user and l.email=p_email and l.role='student'
  and l.accepted_at is not null and l.revoked_at is null
  and w.configuration->'brand'->'studentPortal'='true'::jsonb;
$$;

revoke all on function public.academyos_read_student_id_card(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.academyos_read_student_id_card(uuid,uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
