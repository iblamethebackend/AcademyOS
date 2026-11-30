begin;

create table public.academyos_student_leave_requests (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  student_id text not null check (length(student_id) between 1 and 64),
  guardian_link_id uuid not null,
  guardian_user_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  decision_note text check (decision_note is null or length(btrim(decision_note)) between 1 and 500),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (date '1900-01-01' <= starts_on and starts_on <= ends_on and ends_on <= date '2100-12-31'),
  check (
    (status='pending' and decided_by is null and decided_at is null and decision_note is null)
    or (status<>'pending' and decided_by is not null and decided_at is not null)
  ),
  constraint academyos_student_leave_no_overlap exclude using gist (
    workspace_id with =,student_id with =,daterange(starts_on,ends_on,'[]') with &&
  ) where (status in ('pending','approved'))
);
create index academyos_student_leave_guardian
  on public.academyos_student_leave_requests(workspace_id,guardian_link_id,guardian_user_id,created_at desc,id desc);
create index academyos_student_leave_student
  on public.academyos_student_leave_requests(workspace_id,student_id,created_at desc,id desc);
alter table public.academyos_student_leave_requests enable row level security;
revoke all on public.academyos_student_leave_requests from public,anon,authenticated,service_role;

-- Use the same first rostered class as the family portal.
create function public.academyos_student_leave_class(p_config jsonb,p_student text)
returns jsonb language sql immutable set search_path=''
as $$
  select c.value
  from jsonb_array_elements(coalesce(p_config->'classes','[]')) with ordinality c(value,position)
  where c.value->'studentIds' ? p_student
  order by c.position limit 1;
$$;

create function public.academyos_student_leave_guardian_scope(p_link uuid,p_actor uuid,p_email text,p_revision integer)
returns table(workspace_id uuid,config jsonb,student_id text) language plpgsql set search_path=''
as $$
begin
  return query
  select scope.workspace_id,scope.config,scope.student_id
  from public.academyos_ptm_family_scope(p_link,p_actor,p_email,p_revision) scope
  join auth.users u on u.id=p_actor and lower(u.email)=p_email and u.email_confirmed_at is not null
  where scope.config#>'{brand,parentPortal}'='true'::jsonb
  for share of u;
  if not found then
    raise exception using errcode='42501',message='An active, verified parent link is required.';
  end if;
end;
$$;

create function public.academyos_read_student_leave(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_class text,p_link uuid,p_email text,
  p_reviewed boolean,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  access record;
  workspace uuid:=p_workspace;
  linked_student text;
  config jsonb;
  class_record jsonb;
begin
  if p_page is null or p_page not between 0 and 10000 or p_reviewed is null then
    raise exception using errcode='22023',message='Choose a valid leave requests page.';
  end if;
  if p_link is not null then
    select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
    workspace:=access.workspace_id;
    linked_student:=access.student_id;
    class_record:=public.academyos_student_leave_class(access.config,access.student_id);
  else
    config:=public.academyos_ptm_teacher_scope(workspace,p_revision,p_actor,p_member);
    select c into class_record from jsonb_array_elements(coalesce(config->'classes','[]')) c
    where c->>'id'=p_class and c->>'classTeacherId'=p_member;
    if not found then
      raise exception using errcode='42501',message='Choose a class assigned to you as class teacher.';
    end if;
  end if;

  return (
    with scope_students as materialized (
      select s->>'id' as id,s->>'name' as name
      from jsonb_array_elements(coalesce(config->'students','[]')) s
      where (class_record->'studentIds') ? (s->>'id')
        and public.academyos_student_leave_class(config,s->>'id')->>'id'=p_class
    ), page as materialized (
      select r.*,s.name as student_name
      from public.academyos_student_leave_requests r
      left join scope_students s on s.id=r.student_id
      where r.workspace_id=workspace
        and (
          (p_link is not null and r.guardian_link_id=p_link and r.guardian_user_id=p_actor and r.student_id=linked_student)
          or (p_link is null and s.id is not null and (r.status<>'pending')=p_reviewed)
        )
      order by r.created_at desc,r.id desc limit 21 offset p_page*20
    )
    select jsonb_build_object(
      'canRequest',p_link is not null and coalesce(class_record->>'classTeacherId','')<>'',
      'hasMore',(select count(*)>20 from page),
      'requests',coalesce((select jsonb_agg(jsonb_build_object(
        'id',r.id,'studentName',r.student_name,'startsOn',r.starts_on,'endsOn',r.ends_on,
        'reason',r.reason,'status',r.status,'decisionNote',r.decision_note
      ) order by r.created_at desc,r.id desc) from (select * from page order by created_at desc,id desc limit 20) r),'[]')
    )
  );
end;
$$;

create function public.academyos_submit_student_leave(
  p_link uuid,p_actor uuid,p_email text,p_revision integer,p_id uuid,p_starts date,p_ends date,p_reason text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  access record;
  saved public.academyos_student_leave_requests;
  class_record jsonb;
begin
  select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
  p_reason:=btrim(p_reason);
  if p_id is null or p_starts is null or p_ends is null or p_starts>p_ends
    or p_starts<date '1900-01-01' or p_ends>date '2100-12-31'
    or p_reason is null or length(p_reason) not between 1 and 500 then
    raise exception using errcode='22023',message='Enter a valid date range and leave reason.';
  end if;

  select * into saved from public.academyos_student_leave_requests where id=p_id;
  if not found then
    class_record:=public.academyos_student_leave_class(access.config,access.student_id);
    if coalesce(class_record->>'classTeacherId','')='' then
      raise exception using errcode='42501',message='Ask your school to assign a class teacher before requesting leave.';
    end if;
    insert into public.academyos_student_leave_requests(
      id,workspace_id,student_id,guardian_link_id,guardian_user_id,starts_on,ends_on,reason
    ) values (p_id,access.workspace_id,access.student_id,p_link,p_actor,p_starts,p_ends,p_reason)
    on conflict (id) do nothing;
    select * into strict saved from public.academyos_student_leave_requests where id=p_id;
  end if;

  if saved.workspace_id<>access.workspace_id or saved.guardian_link_id<>p_link or saved.guardian_user_id<>p_actor
    or saved.student_id<>access.student_id or saved.starts_on<>p_starts or saved.ends_on<>p_ends or saved.reason<>p_reason then
    raise exception using errcode='40001',message='This request changed. Refresh the list and try again.';
  end if;
end;
$$;

create function public.academyos_review_student_leave(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_class text,p_id uuid,p_decision text,p_note text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  config jsonb:=public.academyos_ptm_teacher_scope(p_workspace,p_revision,p_actor,p_member);
  class_record jsonb;
  saved public.academyos_student_leave_requests;
begin
  p_note:=nullif(btrim(p_note),'');
  if p_id is null or p_decision is null or p_decision not in ('approved','declined') or length(p_note)>500 then
    raise exception using errcode='22023',message='Choose a valid decision and keep the note within 500 characters.';
  end if;
  select r.* into saved from public.academyos_student_leave_requests r
  where r.id=p_id and r.workspace_id=p_workspace
    and (config->'students') @> jsonb_build_array(jsonb_build_object('id',r.student_id))
  for update;
  class_record:=public.academyos_student_leave_class(config,saved.student_id);
  if saved.id is null or class_record->>'id' is distinct from p_class
    or class_record->>'classTeacherId' is distinct from p_member then
    raise exception using errcode='42501',message='This leave request is outside your current class assignment.';
  end if;

  if saved.status=p_decision and saved.decided_by=p_actor and saved.decision_note is not distinct from p_note then
    return;
  end if;
  if saved.status<>'pending' then
    raise exception using errcode='40001',message='This request was already reviewed. Refresh the list.';
  end if;
  update public.academyos_student_leave_requests
    set status=p_decision,decision_note=p_note,decided_by=p_actor,decided_at=now()
    where id=p_id;
end;
$$;

-- The attendance API already verifies the actor's Teacher role and full period assignment.
-- Verify the same period and roster snapshots before returning student IDs only.
create function public.academyos_attendance_approved_leave(
  p_workspace uuid,p_revision integer,p_period uuid,p_period_revision integer,p_member text
) returns text[] language plpgsql security definer set search_path=''
as $$
declare
  config jsonb;
  period public.academyos_timetable_periods;
begin
  select w.configuration into config from public.academyos_workspaces w
  where w.id=p_workspace and w.revision=p_revision for share;
  select p.* into period from public.academyos_timetable_periods p
  where p.id=p_period and p.workspace_id=p_workspace and p.revision=p_period_revision
    and coalesce(p.cover_teacher_member_id,p.teacher_member_id)=p_member for share;
  if config is null or period.id is null then
    raise exception using errcode='40001',message='The school roster or period changed. Refresh the register.';
  end if;
  return array(
    select r.student_id
    from public.academyos_student_leave_requests r
    join jsonb_array_elements(coalesce(config->'classes','[]')) c
      on c->>'id'=period.class_id and (c->'studentIds') ? r.student_id
    where r.workspace_id=p_workspace and r.status='approved'
      and daterange(r.starts_on,r.ends_on,'[]') @> period.school_date
  );
end;
$$;

revoke all on function public.academyos_student_leave_class(jsonb,text),
  public.academyos_student_leave_guardian_scope(uuid,uuid,text,integer),
  public.academyos_read_student_leave(uuid,integer,uuid,text,text,uuid,text,boolean,integer),
  public.academyos_submit_student_leave(uuid,uuid,text,integer,uuid,date,date,text),
  public.academyos_review_student_leave(uuid,integer,uuid,text,text,uuid,text,text),
  public.academyos_attendance_approved_leave(uuid,integer,uuid,integer,text)
from public,anon,authenticated,service_role;

grant execute on function public.academyos_read_student_leave(uuid,integer,uuid,text,text,uuid,text,boolean,integer),
  public.academyos_submit_student_leave(uuid,uuid,text,integer,uuid,date,date,text),
  public.academyos_review_student_leave(uuid,integer,uuid,text,text,uuid,text,text),
  public.academyos_attendance_approved_leave(uuid,integer,uuid,integer,text)
to service_role;

notify pgrst,'reload schema';
commit;
