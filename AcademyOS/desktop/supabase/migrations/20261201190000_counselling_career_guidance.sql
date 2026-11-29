create table public.academyos_career_guidance_sessions (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 counsellor_actor_id uuid not null,
 counsellor_member_id text not null,
 class_id text not null,
 campus_id text not null,
 student_ids text[] not null check(cardinality(student_ids) between 1 and 100 and array_position(student_ids,null) is null),
 topic text not null check(length(btrim(topic)) between 1 and 120),
 session_on date not null check(isfinite(session_on)),
 starts_at time not null check(starts_at<time '24:00'),
 cancelled_at timestamptz
);
create index on public.academyos_career_guidance_sessions(workspace_id,counsellor_actor_id,counsellor_member_id,session_on,starts_at,id)
 where cancelled_at is null;

alter table public.academyos_career_guidance_sessions enable row level security;
revoke all on public.academyos_career_guidance_sessions from public,anon,authenticated,service_role;

create function public.academyos_career_guidance_roster(
 p_school public.academyos_workspaces,p_actor uuid,p_member text
) returns table(class_id text,class_name text,grade smallint,campus_id text,student_id text,student_name text,student_reference text)
language sql stable set search_path='' as $$
 with classes as (
  select c.value as details,c.value->>'id' as id,c.value->>'campusId' as campus,
   case regexp_replace(lower(btrim(c.value->>'grade')),'^(class|grade|standard|std|year)\.?[[:space:]]*','')
    when '9' then 9 when 'ix' then 9 when '10' then 10 when 'x' then 10
    when '11' then 11 when 'xi' then 11 when '12' then 12 when 'xii' then 12
   end::smallint as year_level
  from jsonb_array_elements(coalesce(p_school.configuration->'classes','[]'::jsonb)) c
 )
 select distinct c.id,
  concat_ws(' ','Class',c.year_level,nullif(btrim(c.details->>'section'),'')),c.year_level,c.campus,
  s.student_id,s.student_name,s.student_reference
 from public.academyos_counselling_caseload(p_school,p_actor,p_member) s
 join classes c on c.campus=s.campus_id and c.details->'studentIds' ? s.student_id
 where c.year_level is not null;
$$;

create function public.academyos_read_career_guidance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_view text,p_class text,p_session uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 zone text;
 today date;
 records jsonb;
 record_ids jsonb;
 has_more boolean := false;
begin
 if p_view is null or p_view not in ('upcoming','classes','students','participants')
  or (p_view='students')<>(p_class is not null)
  or (p_view='participants')<>(p_session is not null)
  or p_page is null or p_page not between 0 and 10000 or (p_view<>'upcoming' and p_page<>0) then
  raise exception using errcode='22023',message='Choose a valid career guidance view.';
 end if;
 select name into zone from pg_timezone_names where name=school.configuration->'school'->>'timezone';
 today := (statement_timestamp() at time zone coalesce(zone,'Asia/Kolkata'))::date;

 if p_view='classes' then
  with eligible as (
   select distinct r.class_id,r.class_name,r.grade,coalesce(campus->>'name','') as campus_name
   from public.academyos_career_guidance_roster(school,p_actor,p_member) r
   join jsonb_array_elements(school.configuration->'campuses') campus on campus->>'id'=r.campus_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',class_id,'name',class_name,'campusName',campus_name)
    order by grade,class_name,campus_name,class_id),'[]'),
   coalesce(jsonb_agg(class_id order by grade,class_name,campus_name,class_id),'[]')
  into records,record_ids from eligible;
 elsif p_view in ('students','participants') then
  with eligible as (
   select r.student_id,r.student_name,r.student_reference
   from public.academyos_career_guidance_roster(school,p_actor,p_member) r
   where (p_view='students' and r.class_id=p_class) or exists(
    select 1 from public.academyos_career_guidance_sessions s
    where s.id=p_session and s.workspace_id=p_workspace and s.counsellor_actor_id=p_actor and s.counsellor_member_id=p_member
     and s.class_id=r.class_id and s.campus_id=r.campus_id and r.student_id=any(s.student_ids)
     and s.cancelled_at is null and s.session_on>=today
   )
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',student_id,'name',student_name,'reference',student_reference)
     order by student_name,student_id),'[]'),
   coalesce(jsonb_agg(student_id order by student_name,student_id),'[]')
  into records,record_ids from eligible;
  if jsonb_array_length(records)=0 then
   raise exception using errcode='42501',message='This roster is outside your assigned access.';
  end if;
 else
  with eligible as materialized (
   select * from public.academyos_career_guidance_roster(school,p_actor,p_member)
  ), scheduled as (
   select s.id,s.topic,s.session_on,s.starts_at,max(r.class_name) as class_name,
    max(campus->>'name') as campus_name,count(distinct r.student_id) as participants
   from public.academyos_career_guidance_sessions s
   join eligible r on r.class_id=s.class_id and r.campus_id=s.campus_id and r.student_id=any(s.student_ids)
   join jsonb_array_elements(school.configuration->'campuses') campus on campus->>'id'=s.campus_id
   where s.workspace_id=p_workspace and s.counsellor_actor_id=p_actor and s.counsellor_member_id=p_member
    and s.cancelled_at is null and s.session_on>=today
   group by s.id
   order by s.session_on,s.starts_at,s.id
   limit 26 offset p_page::bigint*25
  ), numbered as (
   select *,row_number() over(order by session_on,starts_at,id) n from scheduled
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'topic',topic,'className',class_name,'campusName',campus_name,
    'sessionOn',session_on,'startsAt',left(starts_at::text,5),'participants',participants) order by n) filter(where n<=25),'[]'),
   coalesce(jsonb_agg(id order by n) filter(where n<=25),'[]'),count(*)>25
  into records,record_ids,has_more from numbered;
 end if;

 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'career_guidance.'||p_view,
  jsonb_strip_nulls(jsonb_build_object('rows',record_ids,'class',p_class,'session',p_session,'page',p_page)));
 return jsonb_build_object('today',today,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_change_career_guidance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,
 p_class text,p_topic text,p_session_on date,p_starts_at time,p_students text[]
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 zone text;
 today date;
 member_campus text;
 students text[];
 eligible_count integer;
begin
 if p_id is null or p_action is null or p_action not in ('schedule','cancel') then
  raise exception using errcode='22023',message='Choose a valid career guidance action.';
 end if;
 select name into zone from pg_timezone_names where name=school.configuration->'school'->>'timezone';
 today := (statement_timestamp() at time zone coalesce(zone,'Asia/Kolkata'))::date;

 if p_action='schedule' then
  p_topic := btrim(p_topic);
  if p_class is null or p_topic is null or length(p_topic) not between 1 and 120
   or p_session_on is null or not isfinite(p_session_on)
   or p_starts_at is null or p_starts_at>=time '24:00' then
   raise exception using errcode='22023',message='Enter a topic, class, date and start time.';
  end if;
  if p_students is null or cardinality(p_students) not between 1 and 100 or array_position(p_students,null) is not null then
   raise exception using errcode='22023',message='Choose between 1 and 100 students for the session.';
  end if;
  students := array(select distinct student_id from unnest(p_students) student_id order by student_id);
  select min(campus_id),count(distinct student_id) into member_campus,eligible_count
  from public.academyos_career_guidance_roster(school,p_actor,p_member)
  where class_id=p_class and student_id=any(students)
  having count(distinct campus_id)=1;
  if eligible_count is distinct from cardinality(students) then
   raise exception using errcode='42501',message='Choose students from the selected Class 9 to 12 section in your current caseload.';
  end if;
  if p_session_on<today then
   raise exception using errcode='22023',message='Choose today or a future date.';
  end if;
  insert into public.academyos_career_guidance_sessions(id,workspace_id,counsellor_actor_id,counsellor_member_id,
   class_id,campus_id,student_ids,topic,session_on,starts_at)
  values(p_id,p_workspace,p_actor,p_member,p_class,member_campus,students,p_topic,p_session_on,p_starts_at)
  on conflict(id) do nothing;
  if not found and exists(
   select 1 from public.academyos_career_guidance_sessions s where s.id=p_id and s.workspace_id=p_workspace
    and s.counsellor_actor_id=p_actor and s.counsellor_member_id=p_member and s.class_id=p_class
    and s.campus_id=member_campus and s.student_ids=students and s.topic=p_topic and s.session_on=p_session_on
    and s.starts_at=p_starts_at and s.cancelled_at is null
  ) then
   return;
  end if;
 else
  -- Recheck today's roster as well as the session owner before applying or retrying a cancellation.
  update public.academyos_career_guidance_sessions s set cancelled_at=coalesce(cancelled_at,clock_timestamp())
  where s.id=p_id and s.workspace_id=p_workspace and s.counsellor_actor_id=p_actor and s.counsellor_member_id=p_member
   and s.session_on>=today and exists(
    select 1 from public.academyos_career_guidance_roster(school,p_actor,p_member) r
    where r.class_id=s.class_id and r.campus_id=s.campus_id and r.student_id=any(s.student_ids)
   );
 end if;
 if not found then
  raise exception using errcode='40001',message='The session changed or is outside your assigned access. Refresh and try again.';
 end if;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'career_guidance.'||p_action,jsonb_build_array(p_id));
end;
$$;

revoke all on function public.academyos_career_guidance_roster(public.academyos_workspaces,uuid,text) from public,anon,authenticated,service_role;
revoke all on function
 public.academyos_read_career_guidance(uuid,integer,uuid,text,text,text,uuid,integer),
 public.academyos_change_career_guidance(uuid,integer,uuid,text,text,uuid,text,text,date,time,text[])
 from public,anon,authenticated;
grant execute on function
 public.academyos_read_career_guidance(uuid,integer,uuid,text,text,text,uuid,integer),
 public.academyos_change_career_guidance(uuid,integer,uuid,text,text,uuid,text,text,date,time,text[])
 to service_role;
