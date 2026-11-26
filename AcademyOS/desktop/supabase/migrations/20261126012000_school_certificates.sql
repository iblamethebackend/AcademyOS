begin;

create table public.academyos_certificates (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 campus_id text not null check (length(campus_id) between 1 and 64),
 student_label text not null,
 admission_number text not null,
 kind text not null check (kind in ('transfer','bonafide')),
 note text not null default '' check (length(note)<=300),
 status text not null default 'requested' check (status in ('requested','approved','declined','issued','cancelled')),
 revision integer not null default 1,
 requested_at timestamptz not null default now(),
 requested_by uuid references auth.users(id) on delete set null,
 finance_at timestamptz,
 finance_by uuid references auth.users(id) on delete set null,
 library_at timestamptz,
 library_by uuid references auth.users(id) on delete set null,
 decided_at timestamptz,
 decided_by uuid references auth.users(id) on delete set null,
 approver text,
 decision_note text check (length(decision_note)<=300),
 cancelled_at timestamptz,
 cancelled_by uuid references auth.users(id) on delete set null,
 issued_by uuid references auth.users(id) on delete set null,
 issued_on date,
 departure_on date,
 serial integer check (serial>0),
 document jsonb,
 check ((status='issued')=(serial is not null and issued_on is not null and document is not null)),
 check (status<>'issued' or kind<>'transfer' or departure_on is not null),
 unique (workspace_id,serial)
);
create index academyos_certificates_register on public.academyos_certificates(workspace_id,requested_at desc,id desc);
create index academyos_certificates_student on public.academyos_certificates(workspace_id,student_id,requested_at desc);
create unique index academyos_certificates_open_request on public.academyos_certificates(workspace_id,student_id,kind)
 where status in ('requested','approved');
alter table public.academyos_certificates enable row level security;
revoke all on public.academyos_certificates from public,anon,authenticated;
grant select,insert,update on public.academyos_certificates to service_role;

create function public.academyos_certificate_campus(p_config jsonb,p_student text)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with possible as (
  select c.value as campus,
   exists(select 1 from jsonb_array_elements(coalesce(p_config->'classes','[]'::jsonb)) cls
    where cls.value->>'campusId'=c.value->>'id' and (cls.value->'studentIds') ? p_student) as by_class
  from jsonb_array_elements(p_config->'campuses') c
 ), ranked as (
  select p.campus,p.by_class,count(*) over (partition by p.by_class) as matches
  from possible p where p.by_class or (p.campus->'studentIds') ? p_student
 )
 select case when matches=1 then campus end from ranked order by by_class desc limit 1;
$$;

create function public.academyos_update_certificate(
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
 member jsonb;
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
 if p_role='Principal' then
  select m.value into member from jsonb_array_elements(school.configuration->'members') m
   where m.value->>'id'=p_member and m.value->>'role'='Principal' and m.value->>'status'='Active';
  if member is null or not exists(select 1 from jsonb_array_elements(school.configuration->'campuses') c
   where c.value->>'id'=request.campus_id and
    (c.value->>'inChargeId'=p_member or (c.value->'staffIds') ? p_member)) then
   raise exception using errcode='42501',message='This request belongs to another campus.';
  end if;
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
 elsif p_action in ('approve','decline') and p_role='Principal' and request.status='requested'
   and request.finance_at is not null and request.library_at is not null then
  if (public.academyos_certificate_campus(school.configuration,request.student_id)->>'id') is distinct from request.campus_id then
   raise exception using errcode='22023',message='The student’s campus changed. Ask Front Office to start a new request.';
  end if;
  if p_action='decline' and length(btrim(note_value))<5 then
   raise exception using errcode='22023',message='Enter a brief reason for declining the request.';
  end if;
  update public.academyos_certificates set status=case when p_action='approve' then 'approved' else 'declined' end,
   decided_at=now(),decided_by=p_actor,approver=member->>'name',decision_note=nullif(note_value,''),revision=revision+1
   where id=p_id;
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

revoke all on function public.academyos_certificate_campus(jsonb,text),
 public.academyos_update_certificate(uuid,integer,uuid,integer,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_certificate_campus(jsonb,text),
 public.academyos_update_certificate(uuid,integer,uuid,integer,uuid,text,text,text,jsonb) to service_role;
commit;
