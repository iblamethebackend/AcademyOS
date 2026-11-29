begin;

create table public.academyos_medical_leadership_summary_audit (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 actor_id uuid not null,
 member_id text not null,
 leadership_role text not null check (leadership_role in ('Director','Principal')),
 campus_ids text[] not null,
 summary jsonb not null check (jsonb_typeof(summary)='object'),
 read_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_medical_leadership_summary_audit enable row level security;
revoke all on public.academyos_medical_leadership_summary_audit from public,anon,authenticated,service_role;

create function public.academyos_medical_leadership_summary(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,p_campus text
) returns jsonb language plpgsql set search_path='' as $$
declare
 school jsonb;
 school_today date;
 window_start date;
 campuses jsonb;
 selected_ids text[];
 result jsonb;
begin
 if p_role is null or p_role not in ('Director','Principal') then
  raise exception using errcode='42501',message='Leadership access is required.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 school_today:=(statement_timestamp() at time zone coalesce((
  select name from pg_timezone_names where name=school->'school'->>'timezone'
 ),'UTC'))::date;
 window_start:=school_today-27;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'::jsonb),
  coalesce(array_agg(c->>'id' order by c->>'id') filter (where p_campus is null or c->>'id'=p_campus),'{}'::text[])
 into campuses,selected_ids
 from jsonb_array_elements(school->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(school,p_member));
 if p_campus is not null and cardinality(selected_ids)=0 then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 with weekly_visits as (
  select v.campus_id,(v.visited_on-window_start)/7 as week_number,count(*) as visits
  from public.academyos_medical_visits v
  where v.workspace_id=p_workspace and v.campus_id=any(selected_ids)
   and v.visited_on between window_start and school_today
  group by v.campus_id,(v.visited_on-window_start)/7
 ), visit_counts as (
  select count(*) filter (where v.visited_on=school_today) as today,
   count(*) filter (where v.callback_required and v.parent_contacted_at is null) as callbacks
  from public.academyos_medical_visits v
  where v.workspace_id=p_workspace and v.campus_id=any(selected_ids)
   and (v.visited_on=school_today or (v.callback_required and v.parent_contacted_at is null))
 ), recorded_vaccinations as (
  select distinct c.campus_id,a.student_id
  from public.academyos_medical_camps c join public.academyos_medical_camp_attendance a on a.camp_id=c.id
  where c.workspace_id=p_workspace and c.campus_id=any(selected_ids)
   and c.kind='vaccination' and c.camp_on<=school_today and a.status='vaccinated'
 ), student_campuses as materialized (
  select s.id,public.academyos_certificate_campus(school,s.id)->>'id' as campus_id
  from (select distinct value->>'id' as id from jsonb_array_elements(school->'students')) s
  where cardinality(selected_ids)>0
 ), coverage as (
  select s.campus_id,count(*) as students,count(v.student_id) as vaccinated
  from student_campuses s left join recorded_vaccinations v on v.campus_id=s.campus_id and v.student_id=s.id
  where s.campus_id=any(selected_ids)
  group by s.campus_id
 ), campus_metrics as (
  select jsonb_agg(jsonb_build_object(
   'campusId',c->>'id','campusName',c->>'name','students',coalesce(coverage.students,0),
   'vaccinated',coalesce(coverage.vaccinated,0),'visitWeeks',(
    select jsonb_agg(jsonb_build_object(
     'from',window_start+week.n*7,'through',window_start+week.n*7+6,'visits',coalesce(v.visits,0)
    ) order by week.n)
    from generate_series(0,3) week(n)
    left join weekly_visits v on v.campus_id=c->>'id' and v.week_number=week.n
   )
  ) order by c->>'name',c->>'id') as metrics
  from jsonb_array_elements(campuses) c
  left join coverage on coverage.campus_id=c->>'id'
  where c->>'id'=any(selected_ids)
 )
 select jsonb_build_object('campuses',campuses,'today',school_today,
  'counts',jsonb_build_object('today',v.today,'callbacks',v.callbacks),
  'campusMetrics',coalesce(m.metrics,'[]'::jsonb))
 into result from visit_counts v cross join campus_metrics m;

 -- Audit precisely the aggregate response and selected campuses without storing any student identifiers.
 insert into public.academyos_medical_leadership_summary_audit(workspace_id,actor_id,member_id,leadership_role,campus_ids,summary)
 values(p_workspace,p_actor,p_member,p_role,selected_ids,result);
 if not found then raise exception 'Could not audit Medical Room leadership summary access'; end if;
 return result;
end;
$$;

revoke all on function public.academyos_medical_leadership_summary(uuid,integer,uuid,text,text,text)
 from public,anon,authenticated,service_role;

create or replace function public.academyos_medical_staff(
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
 if p_view='summary' then
  return public.academyos_medical_leadership_summary(p_workspace,p_revision,p_actor,p_member,p_role,p_campus);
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
 where c.value->>'id' in (select public.academyos_approval_campuses(school,p_member));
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

notify pgrst,'reload schema';
commit;
