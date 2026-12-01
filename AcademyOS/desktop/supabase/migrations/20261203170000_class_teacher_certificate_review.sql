begin;

alter table public.academyos_certificates
 add column class_review text check (class_review in ('pending','approved','declined')),
 add column class_review_by uuid references auth.users(id) on delete set null,
 add column class_review_at timestamptz,
 add column class_review_note text check (length(btrim(class_review_note)) between 1 and 300),
 add constraint academyos_certificate_class_review_state check (
  case class_review
   when 'pending' then status in ('requested','cancelled') and finance_at is null and library_at is null
    and class_review_by is null and class_review_at is null and class_review_note is null
   when 'approved' then class_review_at is not null
   when 'declined' then class_review_at is not null and status='declined'
   else class_review_by is null and class_review_at is null and class_review_note is null
  end
 );

-- An untouched open request can still go to its class teacher. Preserve requests
-- already cleared at either desk and requests with no class teacher.
update public.academyos_certificates c
set class_review='pending',revision=c.revision+1
from public.academyos_workspaces w
where c.workspace_id=w.id and c.status='requested' and c.finance_at is null and c.library_at is null
 and nullif(public.academyos_student_leave_class(w.configuration,c.student_id)->>'classTeacherId','') is not null
 and public.academyos_certificate_campus(w.configuration,c.student_id)->>'id'=c.campus_id;

create function public.academyos_class_certificate_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_class text)
returns table(config jsonb,roster jsonb) language plpgsql set search_path=''
as $$
begin
 config:=public.academyos_ptm_teacher_scope(p_workspace,p_revision,p_actor,p_member);
 select c->'studentIds' into roster from jsonb_array_elements(coalesce(config->'classes','[]')) c
 where c->>'id'=p_class and c->>'classTeacherId'=p_member;
 if not found then
  raise exception using errcode='42501',message='Choose a class assigned to you as class teacher.';
 end if;
 return next;
end;
$$;

create function public.academyos_read_class_certificates(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_member text,p_class text,p_reviewed boolean,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare access record;
begin
 if p_page is null or p_page not between 0 and 10000 or p_reviewed is null then
  raise exception using errcode='22023',message='Choose a valid certificate requests page.';
 end if;
 select * into access from public.academyos_class_certificate_scope(p_workspace,p_setup_revision,p_actor,p_member,p_class);

 return (
  with page as materialized (
   select c.id,c.kind,c.student_label,c.admission_number,c.requested_at,c.note,c.revision,c.class_review,c.class_review_note
   from public.academyos_certificates c
   where c.workspace_id=p_workspace and access.roster ? c.student_id
    and (access.config->'students') @> jsonb_build_array(jsonb_build_object('id',c.student_id))
    and public.academyos_certificate_campus(access.config,c.student_id)->>'id'=c.campus_id
    and (case when p_reviewed then c.class_review in ('approved','declined')
         else c.class_review='pending' and c.status='requested' end)
   order by c.requested_at desc,c.id desc limit 21 offset p_page*20
  )
  select jsonb_build_object(
   'hasMore',(select count(*)>20 from page),
   'records',coalesce((select jsonb_agg(to_jsonb(r) order by r.requested_at desc,r.id desc)
    from (select * from page order by requested_at desc,id desc limit 20) r),'[]')
  )
 );
end;
$$;

create function public.academyos_review_class_certificate(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_member text,p_class text,p_id uuid,
 p_revision integer,p_decision text,p_note text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 access record;
 request public.academyos_certificates;
 note_value text:=nullif(btrim(p_note),'');
begin
 if p_id is null or p_revision is null or p_revision not between 1 and 2147483646
  or p_decision is null or p_decision not in ('approved','declined') or length(note_value)>300 then
  raise exception using errcode='22023',message='Choose a decision and keep the note within 300 characters.';
 end if;
 select * into access from public.academyos_class_certificate_scope(p_workspace,p_setup_revision,p_actor,p_member,p_class);
 select * into request from public.academyos_certificates c
 where c.id=p_id and c.workspace_id=p_workspace and access.roster ? c.student_id
  and (access.config->'students') @> jsonb_build_array(jsonb_build_object('id',c.student_id))
  and public.academyos_certificate_campus(access.config,c.student_id)->>'id'=c.campus_id
 for update;
 if not found then
  raise exception using errcode='42501',message='This request is outside your current class assignment.';
 end if;
 if request.class_review=p_decision and request.class_review_by=p_actor and request.class_review_note is not distinct from note_value then
  return;
 end if;
 if request.revision<>p_revision or request.status<>'requested' or request.class_review is distinct from 'pending' then
  raise exception using errcode='40001',message='The certificate request changed. Reload the register and try again.';
 end if;

 update public.academyos_certificates set
  class_review=p_decision,class_review_by=p_actor,class_review_at=now(),class_review_note=note_value,
  status=case when p_decision='declined' then 'declined' else 'requested' end,revision=revision+1
 where id=p_id;
end;
$$;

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
  insert into public.academyos_certificates
   (id,workspace_id,student_id,campus_id,student_label,admission_number,kind,note,requested_by,class_review)
   values (p_id,p_workspace,student_id_value,campus->>'id',student->>'name',student->>'admissionNo',kind_value,note_value,p_actor,
    case when nullif(public.academyos_student_leave_class(school.configuration,student_id_value)->>'classTeacherId','') is not null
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

 if (p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null)
  or (p_action='issue' and p_role='Front office' and request.status='approved') then
  if exists(select 1 from public.academyos_fee_charges c where c.workspace_id=p_workspace and c.student_id=request.student_id
    and c.amount>(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r
      where r.charge_id=c.id and r.reversed_at is null)) then
   raise exception using errcode='22023',message='There is an outstanding fee balance. Ask Finance to clear the balance before continuing.';
  end if;
 end if;

 -- Transfer clearance and checkout serialize on the student. Issuance holds an exclusive workspace lock.
 if request.kind='transfer' and ((p_action='clear_library' and p_role='Library' and request.status='requested' and request.library_at is null)
   or (p_action='issue' and p_role='Front office' and request.status='approved')) then
  perform public.academyos_lock_library_borrower(p_workspace,request.student_id);
  if exists(select 1 from public.academyos_library_loans l where l.workspace_id=p_workspace
    and l.student_id=request.student_id and l.returned_at is null) then
   raise exception using errcode='22023',message='This student has open library loans. Return the books before continuing.';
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

revoke all on function public.academyos_class_certificate_scope(uuid,integer,uuid,text,text),
 public.academyos_read_class_certificates(uuid,integer,uuid,text,text,boolean,integer),
 public.academyos_review_class_certificate(uuid,integer,uuid,text,text,uuid,integer,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_class_certificates(uuid,integer,uuid,text,text,boolean,integer),
 public.academyos_review_class_certificate(uuid,integer,uuid,text,text,uuid,integer,text,text)
 to service_role;

-- The request RPC runs as the service role. The roster helper only inspects its JSON argument.
grant execute on function public.academyos_student_leave_class(jsonb,text) to service_role;

notify pgrst,'reload schema';
commit;
