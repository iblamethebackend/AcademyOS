begin;

create table public.academyos_care_alerts (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 student_id text not null check(length(student_id) between 1 and 64),
 title text not null check(length(btrim(title)) between 1 and 100),
 instructions text not null check(length(btrim(instructions)) between 1 and 500),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 withdrawn_at timestamptz,
 unique(workspace_id,id)
);

create index academyos_active_care_alerts on public.academyos_care_alerts(workspace_id,campus_id,student_id,created_at desc,id)
 where withdrawn_at is null;

create table public.academyos_care_alert_audit (
 id bigint generated always as identity primary key,
 workspace_id uuid not null,
 alert_id uuid not null,
 actor_id uuid not null,
 purpose text not null check(purpose in ('medical_read','teacher_read','publish','withdraw')),
 class_id text,
 occurred_at timestamptz not null default clock_timestamp(),
 check((purpose='teacher_read')=(class_id is not null)),
 foreign key(workspace_id,alert_id) references public.academyos_care_alerts(workspace_id,id) on delete cascade
);

create index academyos_care_alert_audit_alert on public.academyos_care_alert_audit(workspace_id,alert_id,occurred_at desc);
alter table public.academyos_care_alerts enable row level security;
alter table public.academyos_care_alert_audit enable row level security;
revoke all on public.academyos_care_alerts,public.academyos_care_alert_audit from public,anon,authenticated,service_role;
revoke all on sequence public.academyos_care_alert_audit_id_seq from public,anon,authenticated,service_role;

create function public.academyos_care_alert_medical_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text
) returns void language plpgsql set search_path='' as $$
declare
 school jsonb;
begin
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 if not exists (select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=p_campus)
  or (public.academyos_certificate_campus(school,p_student)->>'id') is distinct from p_campus
  or not exists (select 1 from jsonb_array_elements(school->'students') s where s.value->>'id'=p_student)
 then
  raise exception using errcode='42501',message='Choose a student at one of your assigned campuses.';
 end if;
end;
$$;

create function public.academyos_read_medical_care_alerts(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 result jsonb;
begin
 perform public.academyos_care_alert_medical_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid care alerts page.';
 end if;
 with selected as materialized (
  select id,title,instructions,created_at
  from public.academyos_care_alerts
  where workspace_id=p_workspace and campus_id=p_campus and student_id=p_student and withdrawn_at is null
  order by created_at desc,id limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by created_at desc,id) n from selected
 ), logged as (
  insert into public.academyos_care_alert_audit(workspace_id,alert_id,actor_id,purpose)
  select p_workspace,id,p_actor,'medical_read' from numbered where n<=20 order by id
  returning alert_id
 )
 select jsonb_build_object(
  'records',coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'instructions',a.instructions) order by a.n),'[]'::jsonb),
  'hasMore',(select count(*)>20 from numbered))
 into result from numbered a join logged l on l.alert_id=a.id;
 return result;
end;
$$;

create function public.academyos_change_care_alert(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_student text,
 p_id uuid,p_action text,p_title text,p_instructions text
) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.academyos_care_alert_medical_scope(p_workspace,p_revision,p_actor,p_member,p_campus,p_student);
 if p_id is null or p_action is null or p_action not in ('publish','withdraw') then
  raise exception using errcode='22023',message='Choose a valid care alert action.';
 end if;
 if p_action='publish' then
  if p_title is null or length(btrim(p_title)) not between 1 and 100 or
     p_instructions is null or length(btrim(p_instructions)) not between 1 and 500 then
   raise exception using errcode='22023',message='Enter a title and instructions for teachers.';
  end if;
  insert into public.academyos_care_alerts(id,workspace_id,campus_id,student_id,title,instructions,created_by)
  values(p_id,p_workspace,p_campus,p_student,btrim(p_title),btrim(p_instructions),p_actor)
  on conflict(id) do nothing;
  if not found then
   if exists(select 1 from public.academyos_care_alerts where id=p_id and workspace_id=p_workspace and campus_id=p_campus
    and student_id=p_student and created_by=p_actor and title=btrim(p_title) and instructions=btrim(p_instructions)) then
    return;
   end if;
   raise exception using errcode='40001',message='This alert could not be published. Open a new alert and try again.';
  end if;
 else
  update public.academyos_care_alerts set withdrawn_at=clock_timestamp()
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus and student_id=p_student and withdrawn_at is null;
  if not found then
   if exists(select 1 from public.academyos_care_alerts where id=p_id and workspace_id=p_workspace
    and campus_id=p_campus and student_id=p_student and withdrawn_at is not null) then return; end if;
   raise exception using errcode='42501',message='This care alert is outside your assigned access.';
  end if;
 end if;

 insert into public.academyos_care_alert_audit(workspace_id,alert_id,actor_id,purpose)
 values(p_workspace,p_id,p_actor,p_action);
end;
$$;

create function public.academyos_read_teacher_care_alerts(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_class text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 member jsonb;
 linked boolean;
 classes jsonb;
 result jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid care alerts page.';
 end if;

 -- Recheck the actor and use the current roster while holding the same workspace revision.
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Refresh care alerts.';
 end if;
 select m.value into member from jsonb_array_elements(school.configuration->'members') m
 where m.value->>'id'=p_member and m.value->>'status'='Active';
 if member is null then
  raise exception using errcode='42501',message='An active Teacher assignment is required.';
 end if;
 perform 1 from public.academyos_invitations i
 where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member
  and i.email=lower(member->>'email') and i.status='accepted' for share;
 linked := found;
 if ((linked and member->>'role'='Teacher') or (
  (linked or school.owner_id=p_actor) and exists (
   select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]'::jsonb)) a
   where a.value->>'memberId'=p_member and a.value->>'userId'=p_actor::text and a.value->'roles' ? 'Teacher'
  )
 )) is not true then
  raise exception using errcode='42501',message='An active Teacher assignment is required.';
 end if;

 select coalesce(jsonb_agg(c.value),'[]'::jsonb) into classes
 from jsonb_array_elements(coalesce(school.configuration->'classes','[]'::jsonb)) c
 where (p_class is null or c.value->>'id'=p_class)
  and (c.value->>'classTeacherId'=p_member or exists (
   select 1 from jsonb_array_elements(coalesce(c.value->'subjectTeachers','[]'::jsonb)) t where t.value->>'memberId'=p_member
  ));
 if p_class is not null and jsonb_array_length(classes)=0 then
  raise exception using errcode='42501',message='Choose a class currently assigned to you.';
 end if;

 -- This projection comes only from the alert and the class roster. Health profiles are never queried.
 with selected as materialized (
  select a.id,a.title,a.instructions,a.created_at,c.value->>'id' as class_id,
   btrim(coalesce(c.value->>'grade','')||' '||coalesce(c.value->>'section','')) as class_name,
   s.value->>'name' as student_name
  from public.academyos_care_alerts a
  join jsonb_array_elements(classes) c on c.value->>'campusId'=a.campus_id and (c.value->'studentIds') ? a.student_id
  join jsonb_array_elements(school.configuration->'students') s on s.value->>'id'=a.student_id
  where a.workspace_id=p_workspace and a.withdrawn_at is null
   and exists(select 1 from jsonb_array_elements(school.configuration->'campuses') campus where campus.value->>'id'=a.campus_id)
   and (select count(*) from jsonb_array_elements(school.configuration->'classes') roster
    where (roster.value->'studentIds') ? a.student_id)=1
  order by a.created_at desc,a.id limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by created_at desc,id) n from selected
 ), logged as (
  insert into public.academyos_care_alert_audit(workspace_id,alert_id,actor_id,purpose,class_id)
  select p_workspace,id,p_actor,'teacher_read',class_id from numbered where n<=20 order by id
  returning alert_id
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object(
  'id',a.id,'title',a.title,'instructions',a.instructions,'studentName',a.student_name,'className',a.class_name
 ) order by a.n),'[]'::jsonb),'hasMore',(select count(*)>20 from numbered))
 into result from numbered a join logged l on l.alert_id=a.id;
 return result;
end;
$$;

revoke all on function public.academyos_care_alert_medical_scope(uuid,integer,uuid,text,text,text),
 public.academyos_read_medical_care_alerts(uuid,integer,uuid,text,text,text,integer),
 public.academyos_change_care_alert(uuid,integer,uuid,text,text,text,uuid,text,text,text),
 public.academyos_read_teacher_care_alerts(uuid,integer,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_medical_care_alerts(uuid,integer,uuid,text,text,text,integer),
 public.academyos_change_care_alert(uuid,integer,uuid,text,text,text,uuid,text,text,text),
 public.academyos_read_teacher_care_alerts(uuid,integer,uuid,text,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
