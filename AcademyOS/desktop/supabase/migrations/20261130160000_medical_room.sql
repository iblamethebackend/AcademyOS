
begin;

create table public.academyos_medical_visits (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 student_id text not null check (length(student_id) between 1 and 64),
 student_name text not null,
 visited_on date not null,
 visited_at timestamptz not null,
 reason text not null check (length(btrim(reason)) between 1 and 1000),
 care_given text not null check (length(btrim(care_given)) between 1 and 1600),
 sent_home boolean not null,
 callback_required boolean not null,
 parent_contacted_at timestamptz,
 recorded_by uuid,
 unique (workspace_id,id)
);

create index academyos_medical_visits_day
 on public.academyos_medical_visits(workspace_id,campus_id,visited_on,visited_at desc,id);
create index academyos_medical_visits_callbacks
 on public.academyos_medical_visits(workspace_id,campus_id,visited_at,id)
 where callback_required and parent_contacted_at is null;
create index academyos_medical_visits_student
 on public.academyos_medical_visits(workspace_id,student_id,visited_at desc,id);

create table public.academyos_medical_access_log (
 id bigint generated always as identity primary key,
 workspace_id uuid not null,
 visit_id uuid not null,
 actor_id uuid not null,
 purpose text not null check (purpose in ('visit_log','callback_queue','guardian_history','record_visit','complete_callback')),
 occurred_at timestamptz not null default clock_timestamp(),
 foreign key (workspace_id,visit_id) references public.academyos_medical_visits(workspace_id,id) on delete cascade
);
create index academyos_medical_access_visit on public.academyos_medical_access_log(workspace_id,visit_id,occurred_at desc);

-- Even the application's service role can only reach these tables through the checked RPCs.
alter table public.academyos_medical_visits enable row level security;
alter table public.academyos_medical_access_log enable row level security;
revoke all on table public.academyos_medical_visits,public.academyos_medical_access_log
 from public,anon,authenticated,service_role;
revoke all on sequence public.academyos_medical_access_log_id_seq from public,anon,authenticated,service_role;

create function public.academyos_medical_staff_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text
) returns jsonb language plpgsql set search_path='' as $$
declare
 school public.academyos_workspaces;
 member jsonb;
 linked boolean;
begin
 -- Hold the configuration in scope until the visit and any audit entries are committed.
 select * into school from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for share;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload the Medical Room.';
 end if;

 if p_role in ('Director','Principal') then
  member := public.academyos_approval_member(p_workspace,school.configuration,p_actor,p_role,p_member);
 elsif p_role='Medical Room' then
  select m.value into member from jsonb_array_elements(school.configuration->'members') m
   where m.value->>'id'=p_member and m.value->>'status'='Active';
  if member is not null then
   perform 1 from public.academyos_invitations i
    where i.workspace_id=p_workspace and i.user_id=p_actor and i.member_id=p_member
      and i.email=lower(member->>'email') and i.status='accepted' for share;
   linked := found;
   if ((linked and member->>'role'='Medical Room') or (
    (linked or school.owner_id=p_actor) and exists (
     select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]'::jsonb)) a
     where a.value->>'memberId'=p_member and a.value->>'userId'=p_actor::text and a.value->'roles' ? 'Medical Room'
    )
   )) is not true then
    member := null;
   end if;
  end if;
 end if;
 if member is null then
  raise exception using errcode='42501',message='An active assignment in this school is required.';
 end if;
 return school.configuration;
end;
$$;

create function public.academyos_medical_staff(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_view text,
 p_campus text,p_on date,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 zone text;
 today date;
 selected_on date;
 campus_ids text[];
 campuses jsonb;
 records jsonb;
 counts jsonb;
 has_more boolean;
begin
 if p_role is null or p_view is null or p_page is null or p_page not between 0 and 10000
    or p_query is null or length(p_query)>100 or not (
      (p_role='Medical Room' and p_view in ('log','callbacks','students','context'))
      or (p_role in ('Director','Principal') and p_view='summary')
    ) then
  raise exception using errcode='22023',message='Choose a valid Medical Room view.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 select name into zone from pg_timezone_names where name=school->'school'->>'timezone';
 zone := coalesce(zone,'UTC');
 today := (statement_timestamp() at time zone zone)::date;
 selected_on := coalesce(p_on,today);
 if not isfinite(selected_on) or selected_on>today then
  raise exception using errcode='22023',message='Choose today or an earlier visit date.';
 end if;

 select coalesce(array_agg(c.value->>'id'),array[]::text[]),
        coalesce(jsonb_agg(jsonb_build_object('id',c.value->>'id','name',c.value->>'name')
          order by c.value->>'name',c.value->>'id'),'[]'::jsonb)
 into campus_ids,campuses
 from jsonb_array_elements(school->'campuses') c
 where p_role='Director' or c.value->>'id' in (select public.academyos_approval_campuses(school,p_member));
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 if p_view='context' then
  return jsonb_build_object('campuses',campuses,'today',today);
 end if;

 if p_view='students' then
  if p_campus is null or length(btrim(p_query))<2 then
   return jsonb_build_object('records','[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'reference',s.reference)
   order by lower(s.name),s.id),'[]'::jsonb) into records
  from public.academyos_department_asset_borrowers(school,p_campus,'student',btrim(p_query),null) s;
  return jsonb_build_object('records',records);
 end if;

 select jsonb_build_object(
  'today',count(*) filter (where visited_on=today),
  'callbacks',count(*) filter (where callback_required and parent_contacted_at is null)
 ) into counts
 from public.academyos_medical_visits
 where workspace_id=p_workspace and campus_id=any(campus_ids)
  and (p_campus is null or campus_id=p_campus)
  and (visited_on=today or (callback_required and parent_contacted_at is null));

 if p_view='summary' then
  return jsonb_build_object('campuses',campuses,'counts',counts,'today',today);
 end if;

 -- Return only rows whose access events were inserted by this statement.
 with selected as materialized (
  select id,campus_id,student_name,visited_at,reason,care_given,sent_home,callback_required,parent_contacted_at
  from public.academyos_medical_visits
  where workspace_id=p_workspace and campus_id=any(campus_ids)
   and (p_campus is null or campus_id=p_campus)
   and ((p_view='log' and visited_on=selected_on)
    or (p_view='callbacks' and callback_required and parent_contacted_at is null))
  order by case when p_view='callbacks' then visited_at end,
   case when p_view='log' then visited_at end desc,id
  limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by case when p_view='callbacks' then visited_at end,
   case when p_view='log' then visited_at end desc,id) n from selected
 ), logged as (
  insert into public.academyos_medical_access_log(workspace_id,visit_id,actor_id,purpose)
  select p_workspace,id,p_actor,case when p_view='log' then 'visit_log' else 'callback_queue' end
  from numbered where n<=20 order by id
  returning visit_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',v.id,'campusId',v.campus_id,'studentName',v.student_name,'visitedAt',v.visited_at,'reason',v.reason,
  'careGiven',v.care_given,'sentHome',v.sent_home,'contactedAt',v.parent_contacted_at,
  'callback',case when v.parent_contacted_at is not null then 'contacted'
                  when v.callback_required then 'pending' else 'not_needed' end
 ) order by v.n),'[]'::jsonb),(select count(*)>20 from numbered)
 into records,has_more from numbered v join logged l on l.visit_id=v.id;

 return jsonb_build_object('campuses',campuses,'counts',counts,'records',records,'hasMore',has_more,
  'today',today,'timezone',zone);
end;
$$;

create function public.academyos_medical_record(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_campus text,p_student text,
 p_reason text,p_care text,p_sent_home boolean,p_callback text
) returns void language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 student_name text;
 zone text;
 visited timestamptz:=statement_timestamp();
begin
 if p_id is null or p_campus is null or p_student is null or p_sent_home is null
    or p_reason is null or length(btrim(p_reason)) not between 1 and 1000
    or p_care is null or length(btrim(p_care)) not between 1 and 1600
    or p_callback is null or p_callback not in ('not_needed','pending','contacted') then
  raise exception using errcode='22023',message='Enter a student, reason for the visit and care given.';
 end if;
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 if not exists (select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=p_campus)
    or (public.academyos_certificate_campus(school,p_student)->>'id') is distinct from p_campus then
  raise exception using errcode='42501',message='Choose a student rostered at one of your assigned campuses.';
 end if;
 select s.value->>'name' into student_name from jsonb_array_elements(school->'students') s where s.value->>'id'=p_student;
 if student_name is null then
  raise exception using errcode='22023',message='Choose a student from this campus roster.';
 end if;
 select name into zone from pg_timezone_names where name=school->'school'->>'timezone';
 zone := coalesce(zone,'UTC');

 insert into public.academyos_medical_visits(
  id,workspace_id,campus_id,student_id,student_name,visited_on,visited_at,reason,care_given,
  sent_home,callback_required,parent_contacted_at,recorded_by
 ) values (
  p_id,p_workspace,p_campus,p_student,student_name,(visited at time zone zone)::date,visited,
  btrim(p_reason),btrim(p_care),p_sent_home,p_callback='pending',
  case when p_callback='contacted' then visited end,p_actor
 ) on conflict (id) do nothing;

 if found then
  insert into public.academyos_medical_access_log(workspace_id,visit_id,actor_id,purpose)
   values(p_workspace,p_id,p_actor,'record_visit');
 elsif not exists (
  select 1 from public.academyos_medical_visits v
   where v.id=p_id and v.workspace_id=p_workspace and v.campus_id=p_campus and v.student_id=p_student
    and v.recorded_by=p_actor and v.reason=btrim(p_reason) and v.care_given=btrim(p_care)
    and v.sent_home=p_sent_home and (
     (v.callback_required and p_callback='pending') or (
      not v.callback_required and (v.parent_contacted_at is not null)=(p_callback='contacted') and p_callback<>'pending'
     )
    )
 ) then
  raise exception using errcode='40001',message='This visit could not be saved. Open a new visit and try again.';
 end if;
end;
$$;

create function public.academyos_medical_complete_callback(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid
) returns void language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 needs_callback boolean;
 contacted_at timestamptz;
begin
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 select v.callback_required,v.parent_contacted_at into needs_callback,contacted_at from public.academyos_medical_visits v
  where v.id=p_id and v.workspace_id=p_workspace
    and v.campus_id in (select public.academyos_approval_campuses(school,p_member)) for update;
 if not found then
  raise exception using errcode='42501',message='Choose a visit at one of your assigned campuses.';
 end if;
 if not needs_callback then
  raise exception using errcode='40001',message='This visit has no pending callback.';
 end if;
 if contacted_at is null then
  update public.academyos_medical_visits set parent_contacted_at=clock_timestamp() where id=p_id;
  insert into public.academyos_medical_access_log(workspace_id,visit_id,actor_id,purpose)
   values(p_workspace,p_id,p_actor,'complete_callback');
 end if;
end;
$$;

create function public.academyos_medical_guardian(
 p_link uuid,p_actor uuid,p_email text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 workspace uuid;
 school jsonb;
 child text;
 zone text;
 records jsonb;
 has_more boolean;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid visit history page.';
 end if;
 select l.workspace_id into workspace from public.academyos_family_links l
  where l.id=p_link and l.user_id=p_actor and l.email=p_email and l.role='guardian'
   and l.accepted_at is not null and l.revoked_at is null;
 if not found then return null; end if;

 select w.configuration into school from public.academyos_workspaces w where w.id=workspace for share;
 if not found or school->'brand'->'parentPortal' is distinct from 'true'::jsonb then return null; end if;
 select l.student_id into child from public.academyos_family_links l
  where l.id=p_link and l.workspace_id=workspace and l.user_id=p_actor and l.email=p_email and l.role='guardian'
   and l.accepted_at is not null and l.revoked_at is null for share;
 if not found or not exists (select 1 from jsonb_array_elements(school->'students') s where s.value->>'id'=child)
  then return null; end if;
 select name into zone from pg_timezone_names where name=school->'school'->>'timezone';

 with selected as materialized (
  select id,visited_at,reason,care_given,sent_home,parent_contacted_at
  from public.academyos_medical_visits
  where workspace_id=workspace and student_id=child
  order by visited_at desc,id limit 21 offset p_page::bigint*20
 ), numbered as materialized (
  select *,row_number() over(order by visited_at desc,id) n from selected
 ), logged as (
  insert into public.academyos_medical_access_log(workspace_id,visit_id,actor_id,purpose)
  select workspace,id,p_actor,'guardian_history' from numbered where n<=20 order by id
  returning visit_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'visitedAt',v.visited_at,
  'reason',v.reason,'careGiven',v.care_given,'sentHome',v.sent_home,'contactedAt',v.parent_contacted_at)
  order by v.n),'[]'::jsonb),(select count(*)>20 from numbered)
 into records,has_more from numbered v join logged l on l.visit_id=v.id;

 return jsonb_build_object('records',records,'hasMore',has_more,'timezone',coalesce(zone,'UTC'));
end;
$$;

revoke all on function public.academyos_medical_staff_scope(uuid,integer,uuid,text,text),
 public.academyos_medical_staff(uuid,integer,uuid,text,text,text,text,date,text,integer),
 public.academyos_medical_record(uuid,integer,uuid,text,uuid,text,text,text,text,boolean,text),
 public.academyos_medical_complete_callback(uuid,integer,uuid,text,uuid),
 public.academyos_medical_guardian(uuid,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_staff(uuid,integer,uuid,text,text,text,text,date,text,integer),
 public.academyos_medical_record(uuid,integer,uuid,text,uuid,text,text,text,text,boolean,text),
 public.academyos_medical_complete_callback(uuid,integer,uuid,text,uuid),
 public.academyos_medical_guardian(uuid,uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
