alter table public.academyos_counselling_cases add column reporting_theme text
 check (reporting_theme in ('academic_pressure','peer_relationships','school_adjustment','wellbeing','career_guidance','other'));
create index on public.academyos_counselling_cases(workspace_id,campus_id);
create index on public.academyos_counselling_referrals(workspace_id,student_id,created_at);

create function public.academyos_counselling_case_themes(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 result jsonb;
 disclosed jsonb;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid case themes page.';
 end if;

 with selected as (
  select c.student_id,c.student_name,c.student_reference,s.reporting_theme
  from public.academyos_counselling_caseload(school,p_actor,p_member) c
  join public.academyos_counselling_cases s on s.workspace_id=p_workspace and s.student_id=c.student_id
  order by c.student_name,c.student_id limit 26 offset p_page::bigint*25
 ), numbered as (
  select *,row_number() over(order by student_name,student_id) as n from selected
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object('id',student_id,'studentName',student_name,
   'reference',student_reference,'theme',reporting_theme) order by n) filter(where n<=25),'[]'),'hasMore',count(*)>25),
   coalesce(jsonb_agg(student_id order by n) filter(where n<=25),'[]')
 into result,disclosed from numbered;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'case_theme.list',
  jsonb_build_object('page',p_page,'rows',disclosed));
 return result;
end;
$$;

create function public.academyos_set_counselling_case_theme(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text,p_theme text,p_expected text
) returns void language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 prior text;
begin
 if p_theme is not null and p_theme not in ('academic_pressure','peer_relationships','school_adjustment','wellbeing','career_guidance','other') then
  raise exception using errcode='22023',message='Choose a reporting theme from the list.';
 end if;
 select s.reporting_theme into prior from public.academyos_counselling_cases s
 where s.workspace_id=p_workspace and s.student_id=p_student and s.counsellor_actor_id=p_actor and s.counsellor_member_id=p_member
  and exists (select 1 from public.academyos_counselling_caseload(school,p_actor,p_member) c where c.student_id=p_student)
 for update;
 if not found then
  raise exception using errcode='42501',message='Choose a student in your current caseload.';
 end if;
 if prior is not distinct from p_theme then return; end if;
 if prior is distinct from p_expected then
  raise exception using errcode='40001',message='The theme changed. Refresh the caseload and try again.';
 end if;
 update public.academyos_counselling_cases set reporting_theme=p_theme
 where workspace_id=p_workspace and student_id=p_student;
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'case_theme.update',jsonb_build_array(p_student));
end;
$$;

create function public.academyos_counselling_leadership_trends(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 zone text;
 current_month date;
 result jsonb;
begin
 if p_role is null or p_role not in ('Director','Principal') then
  raise exception using errcode='42501',message='Leadership access is required.';
 end if;
 school := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,p_role);
 select coalesce((select name from pg_timezone_names where name=school.configuration->'school'->>'timezone'),'Asia/Kolkata') into zone;
 current_month := date_trunc('month',statement_timestamp() at time zone zone)::date;

 -- A case is counted once, in its campus, and is eligible only while the student still
 -- belongs to that campus. The first referral is its opening date.
 with campuses as materialized (
  select c->>'id' as id,c->>'name' as name
  from jsonb_array_elements(school.configuration->'campuses') c
  where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member))
 ), scoped as materialized (
  select s.student_id,s.campus_id,s.reporting_theme
  from public.academyos_counselling_cases s join campuses c on c.id=s.campus_id
  where s.workspace_id=p_workspace
   and exists(select 1 from jsonb_array_elements(school.configuration->'students') student where student->>'id'=s.student_id)
   and s.campus_id=public.academyos_certificate_campus(school.configuration,s.student_id)->>'id'
 ), totals as (
  select campus_id,count(*) as cases from scoped group by campus_id
 ), theme_counts as (
  select campus_id,reporting_theme
  from scoped where reporting_theme is not null group by campus_id,reporting_theme having count(*)>=5
 ), first_referrals as (
  select s.campus_id,date_trunc('month',first_referral.created_at at time zone zone)::date as opened_in
  from scoped s cross join lateral (
   select r.created_at from public.academyos_counselling_referrals r
   where r.workspace_id=p_workspace and r.student_id=s.student_id order by r.created_at limit 1
  ) first_referral
 ), openings as (
  select campus_id,opened_in,count(*) as cases from first_referrals
  where opened_in>=(current_month-interval '4 months')::date and opened_in<current_month
  group by campus_id,opened_in
 ), published_counts as (
  select campus_id,sum(cases) as cases from openings where cases>=5 group by campus_id
 ), months as (
  select (current_month-n*interval '1 month')::date as from_date from generate_series(1,4) n
 )
 select jsonb_build_object('campuses',coalesce(jsonb_agg(jsonb_build_object(
  'campusId',c.id,'campusName',c.name,
  -- Hide a total if subtracting the published months would disclose a group below five.
  'caseCount',case when t.cases-coalesce(published.cases,0)>=5 then t.cases end,
  'months',(select jsonb_agg(jsonb_build_object('from',m.from_date,'count',case when o.cases>=5 then o.cases end) order by m.from_date)
   from months m left join openings o on o.opened_in=m.from_date and o.campus_id=c.id),
  'themes',coalesce((select jsonb_agg(reporting_theme order by reporting_theme) from theme_counts where campus_id=c.id),'[]')
 ) order by c.name,c.id),'[]'))
 into result from campuses c left join totals t on t.campus_id=c.id
 left join published_counts published on published.campus_id=c.id;

 -- Store only the scope and released aggregates. A failed audit prevents the release.
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'leadership.trends',
  jsonb_build_object('role',p_role,'summary',result));
 return result;
end;
$$;

revoke all on function
 public.academyos_counselling_case_themes(uuid,integer,uuid,text,integer),
 public.academyos_set_counselling_case_theme(uuid,integer,uuid,text,text,text,text),
 public.academyos_counselling_leadership_trends(uuid,integer,uuid,text,text)
 from public,anon,authenticated;
grant execute on function
 public.academyos_counselling_case_themes(uuid,integer,uuid,text,integer),
 public.academyos_set_counselling_case_theme(uuid,integer,uuid,text,text,text,text),
 public.academyos_counselling_leadership_trends(uuid,integer,uuid,text,text)
 to service_role;
