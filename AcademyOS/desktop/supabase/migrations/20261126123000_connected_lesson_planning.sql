begin;

create table public.academyos_syllabus_topics (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 teacher_member_id text not null check (length(teacher_member_id) between 1 and 64),
 class_id text not null check (length(class_id) between 1 and 64),
 subject text not null check (length(btrim(subject)) between 1 and 60),
 year_start date not null,
 title text not null check (length(btrim(title)) between 1 and 120),
 covered_at timestamptz,
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now()
);
create unique index academyos_syllabus_scope_title on public.academyos_syllabus_topics
 (workspace_id,year_start,teacher_member_id,class_id,subject,lower(title));

create table public.academyos_lesson_plans (
 id uuid primary key,
 topic_id uuid not null references public.academyos_syllabus_topics(id) on delete cascade,
 title text not null check (length(btrim(title)) between 3 and 120),
 school_date date not null,
 objective text not null check (length(btrim(objective)) between 10 and 700),
 activities text not null default '' check (length(activities)<=2500),
 materials text not null default '' check (length(materials)<=300),
 status text not null check (status in ('draft','ready','taught')),
 taught_at timestamptz,
 revision integer not null default 1 check (revision>0),
 check ((status='taught')=(taught_at is not null))
);
create index academyos_lesson_topic_date on public.academyos_lesson_plans(topic_id,school_date desc,id);

alter table public.academyos_syllabus_topics enable row level security;
alter table public.academyos_lesson_plans enable row level security;
revoke all on public.academyos_syllabus_topics,public.academyos_lesson_plans from public,anon,authenticated,service_role;
grant select,insert,update on public.academyos_syllabus_topics,public.academyos_lesson_plans to service_role;

create function public.academyos_read_lesson_planner(
 p_workspace uuid,p_workspace_revision integer,p_member text,p_class text,p_subject text,p_year date,p_offset integer
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with topics as (
  select t.* from public.academyos_syllabus_topics t
  join public.academyos_workspaces w on w.id=t.workspace_id and w.revision=p_workspace_revision
  where t.workspace_id=p_workspace and t.teacher_member_id=p_member and t.class_id=p_class
   and t.subject=p_subject and t.year_start=p_year
 ), plans as (
  select l.* from public.academyos_lesson_plans l join topics t on t.id=l.topic_id
  order by l.school_date desc,l.id limit 13 offset greatest(p_offset,0)
 )
 select case when exists(select 1 from public.academyos_workspaces where id=p_workspace and revision=p_workspace_revision)
 then jsonb_build_object(
  'topics', coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'covered',covered_at is not null,'revision',revision)
   order by created_at,id) from topics),'[]'),
  'plans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'topicId',topic_id,'title',title,'date',school_date,
   'objective',objective,'activities',activities,'materials',materials,'status',status,'revision',revision)
   order by school_date desc,id) from plans),'[]')
 ) end;
$$;

create function public.academyos_write_lesson_planner(
 p_workspace uuid,p_workspace_revision integer,p_member text,p_class text,p_subject text,p_year date,
 p_record uuid,p_revision integer,p_action text,p_data jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 topic public.academyos_syllabus_topics;
 plan public.academyos_lesson_plans;
 lesson_date date;
begin
 -- The route verifies the current Teacher assignment and the selected class and subject.
 select configuration into school from public.academyos_workspaces
 where id=p_workspace and revision=p_workspace_revision for share;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload your lesson planner.';
 end if;
 if p_year is distinct from (school->'academic'->>'start')::date then
  raise exception using errcode='40001',message='The academic year changed. Reload your lesson planner.';
 end if;

 if p_action='save_topic' and p_revision=0 then
  insert into public.academyos_syllabus_topics(id,workspace_id,teacher_member_id,class_id,subject,year_start,title)
  values(p_record,p_workspace,p_member,p_class,p_subject,p_year,p_data->>'title') on conflict(id) do nothing;
  if found or exists (
   select 1 from public.academyos_syllabus_topics t
   where t.id=p_record and t.workspace_id=p_workspace and t.teacher_member_id=p_member and t.class_id=p_class
     and t.subject=p_subject and t.year_start=p_year and t.revision=1 and t.title=p_data->>'title'
  ) then return; end if;
  raise exception using errcode='40001',message='This topic already exists. Reload the syllabus.';
 end if;

 if p_action in ('save_topic','set_coverage') then
  update public.academyos_syllabus_topics
  set title=case when p_action='save_topic' then p_data->>'title' else title end,
      covered_at=case when p_action='save_topic' then covered_at
           when (p_data->>'covered')::boolean then coalesce(covered_at,now()) else null end,
      revision=revision+1
  where id=p_record and workspace_id=p_workspace and teacher_member_id=p_member and class_id=p_class
   and subject=p_subject and year_start=p_year and revision=p_revision;
  if found then return; end if;
  raise exception using errcode='40001',message='This topic changed. Reload the syllabus and try again.';
 end if;

 if p_action='save_plan' then
  lesson_date:=(p_data->>'date')::date;
  if lesson_date is null or lesson_date<p_year or lesson_date>(school->'academic'->>'end')::date
    or coalesce(p_data->>'status','') not in ('draft','ready') then
   raise exception using errcode='22023',message='Choose a lesson date within the academic year and a valid status.';
  end if;
  select t.* into topic from public.academyos_syllabus_topics t
  where t.id=(p_data->>'topicId')::uuid and t.workspace_id=p_workspace and t.teacher_member_id=p_member
   and t.class_id=p_class and t.subject=p_subject and t.year_start=p_year
  for share;
  if not found then
   raise exception using errcode='22023',message='Choose a syllabus topic for this class and subject.';
  end if;
  if p_revision=0 then
   insert into public.academyos_lesson_plans(id,topic_id,title,school_date,objective,activities,materials,status)
   values(p_record,topic.id,p_data->>'title',lesson_date,p_data->>'objective',p_data->>'activities',p_data->>'materials',p_data->>'status')
   on conflict(id) do nothing;
   if found or exists (
    select 1 from public.academyos_lesson_plans l where l.id=p_record and l.topic_id=topic.id and l.revision=1
     and l.title=p_data->>'title' and l.school_date=lesson_date and l.objective=p_data->>'objective'
     and l.activities=p_data->>'activities' and l.materials=p_data->>'materials' and l.status=p_data->>'status'
   ) then return; end if;
   raise exception using errcode='40001',message='This lesson plan already exists. Reload your list.';
  end if;
 end if;

 select l.* into plan from public.academyos_lesson_plans l
 join public.academyos_syllabus_topics t on t.id=l.topic_id
 where l.id=p_record and l.revision=p_revision and t.workspace_id=p_workspace and t.teacher_member_id=p_member
   and t.class_id=p_class and t.subject=p_subject and t.year_start=p_year
 for update of l;
 if not found then
  raise exception using errcode='40001',message='This lesson plan changed. Reload it to get the latest version.';
 end if;

 if p_action='save_plan' and plan.status in ('draft','ready') then
  update public.academyos_lesson_plans set topic_id=topic.id,title=p_data->>'title',school_date=lesson_date,
   objective=p_data->>'objective',activities=p_data->>'activities',materials=p_data->>'materials',
   status=p_data->>'status',revision=revision+1 where id=plan.id;
 elsif p_action='mark_taught' and plan.status='ready' then
  update public.academyos_lesson_plans set status='taught',taught_at=now(),revision=revision+1 where id=plan.id;
 elsif p_action='reopen_plan' and plan.status='taught' then
  update public.academyos_lesson_plans set status='ready',taught_at=null,revision=revision+1 where id=plan.id;
 else
  raise exception using errcode='40001',message='This action is unavailable for the current lesson status.';
 end if;
end;
$$;

create function public.academyos_syllabus_coverage(p_workspace uuid,p_revision integer,p_year date)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with counts as (
  select t.teacher_member_id as member_id,t.class_id,t.subject,count(*)::integer as total,count(t.covered_at)::integer as covered
  from public.academyos_syllabus_topics t
  join public.academyos_workspaces w on w.id=t.workspace_id and w.revision=p_revision
  where t.workspace_id=p_workspace and t.year_start=p_year
  group by t.teacher_member_id,t.class_id,t.subject
 )
 select case when exists(select 1 from public.academyos_workspaces where id=p_workspace and revision=p_revision)
 then coalesce((select jsonb_agg(to_jsonb(counts)) from counts),'[]') end;
$$;

revoke all on function public.academyos_read_lesson_planner(uuid,integer,text,text,text,date,integer),
 public.academyos_write_lesson_planner(uuid,integer,text,text,text,date,uuid,integer,text,jsonb),
 public.academyos_syllabus_coverage(uuid,integer,date) from public,anon,authenticated;
grant execute on function public.academyos_read_lesson_planner(uuid,integer,text,text,text,date,integer),
 public.academyos_write_lesson_planner(uuid,integer,text,text,text,date,uuid,integer,text,jsonb),
 public.academyos_syllabus_coverage(uuid,integer,date) to service_role;

commit;
