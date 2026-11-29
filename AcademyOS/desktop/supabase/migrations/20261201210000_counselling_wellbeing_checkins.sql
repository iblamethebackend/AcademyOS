create table public.academyos_wellbeing_checkins (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null,
 week_of date not null check(extract(isodow from week_of)=1),
 mood smallint not null check(mood between 1 and 5),
 schoolwork smallint not null check(schoolwork between 1 and 5),
 primary key(workspace_id,student_id,week_of)
);

alter table public.academyos_wellbeing_checkins enable row level security;
revoke all on public.academyos_wellbeing_checkins from public,anon,authenticated,service_role;

create function public.academyos_wellbeing_week(p_configuration jsonb)
returns date language sql stable set search_path='' as $$
 select date_trunc('week',statement_timestamp() at time zone coalesce(
  (select name from pg_timezone_names where name=p_configuration->'school'->>'timezone'),'Asia/Kolkata'))::date;
$$;

-- A null week reads only the student's receipt. A supplied week records a check-in once.
create function public.academyos_student_wellbeing(
 p_link uuid,p_actor uuid,p_email text,p_week date,p_mood integer,p_schoolwork integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces;
 workspace uuid;
 student text;
 minimum_grade integer;
 current_week date;
 submitted boolean;
begin
 if (p_week is null and (p_mood is not null or p_schoolwork is not null))
  or (p_week is not null and (p_mood is null or p_schoolwork is null
   or p_mood not between 1 and 5 or p_schoolwork not between 1 and 5)) then
  raise exception using errcode='22023',message='Choose one answer for each check-in question.';
 end if;

 select l.workspace_id into workspace from public.academyos_family_links l
 where l.id=p_link and l.user_id=p_actor and l.email=p_email and l.role='student'
  and l.accepted_at is not null and l.revoked_at is null;
 if not found then
  raise exception using errcode='42501',message='An active student portal link is required.';
 end if;
 select w.* into school from public.academyos_workspaces w where w.id=workspace for share;
 if not found or school.configuration#>'{brand,studentPortal}' is distinct from 'true'::jsonb then
  raise exception using errcode='42501',message='The student portal is unavailable.';
 end if;

 select l.student_id into student from public.academyos_family_links l
 where l.id=p_link and l.workspace_id=workspace and l.user_id=p_actor and l.email=p_email and l.role='student'
  and l.accepted_at is not null and l.revoked_at is null for share;
 minimum_grade := coalesce((substring(
  (school.configuration#>'{brand,studentPortalMinGrade}')::text from '^([1-9]|1[0-2])$'))::integer,6);
 if not found or not exists(
  select 1 from jsonb_array_elements(school.configuration->'students') s where s->>'id'=student
   and (substring(lower(btrim(s->>'grade')) from '^(?:(?:grade|class|std\.?|year)\s+)?([1-9]|1[0-2])$'))::integer>=minimum_grade
 ) then
  raise exception using errcode='42501',message='An active student portal link is required.';
 end if;

 current_week := public.academyos_wellbeing_week(school.configuration);
 if p_week is null then
  select exists(select 1 from public.academyos_wellbeing_checkins w
   where w.workspace_id=workspace and w.student_id=student and w.week_of=current_week) into submitted;
 else
  if p_week<>current_week then
   raise exception using errcode='40001',message='A new check-in week has started. Refresh the form and try again.';
  end if;
  insert into public.academyos_wellbeing_checkins(workspace_id,student_id,week_of,mood,schoolwork)
  values(workspace,student,current_week,p_mood,p_schoolwork)
  on conflict(workspace_id,student_id,week_of) do nothing;
  submitted := true;
 end if;
 perform public.academyos_counselling_log(workspace,p_actor,p_link::text,
  case when p_week is null then 'wellbeing.student_receipt' else 'wellbeing.student_submit' end,
  jsonb_build_object('weekOf',current_week));
 return jsonb_build_object('weekOf',current_week,'submitted',submitted);
end;
$$;

create function public.academyos_wellbeing_trends(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school public.academyos_workspaces := public.academyos_counselling_scope(p_workspace,p_revision,p_actor,p_member,'Counsellor');
 current_week date := public.academyos_wellbeing_week(school.configuration);
 trends jsonb;
 released jsonb;
begin
 -- Fixed completed-week windows, five distinct students per visible point, and half-point rounding.
 -- Suppressed weeks are identical to empty weeks. No counts, names, filters, or drill-down data.
 with stats as (
  select w.week_of,round(avg(w.mood)*2)/2 as mood,round(avg(w.schoolwork)*2)/2 as schoolwork
  from public.academyos_wellbeing_checkins w
  join (select distinct student_id from public.academyos_counselling_caseload(school,p_actor,p_member)) c using(student_id)
  where w.workspace_id=p_workspace and w.week_of>=current_week-56 and w.week_of<current_week
  group by w.week_of having count(*)>=5
 ), weeks as (
  select current_week-7*n as week_of from generate_series(1,8) n
 )
 select jsonb_agg(jsonb_build_object('weekOf',weeks.week_of,'mood',stats.mood,'schoolwork',stats.schoolwork) order by weeks.week_of desc),
  coalesce(jsonb_agg(weeks.week_of order by weeks.week_of desc) filter(where stats.week_of is not null),'[]')
 into trends,released from weeks left join stats using(week_of);
 perform public.academyos_counselling_log(p_workspace,p_actor,p_member,'wellbeing.trends',
  jsonb_build_object('from',current_week-56,'through',current_week-1,'releasedWeeks',released));
 return jsonb_build_object('weeks',trends);
end;
$$;

revoke all on function public.academyos_wellbeing_week(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.academyos_student_wellbeing(uuid,uuid,text,date,integer,integer),
 public.academyos_wellbeing_trends(uuid,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.academyos_student_wellbeing(uuid,uuid,text,date,integer,integer),
 public.academyos_wellbeing_trends(uuid,integer,uuid,text) to service_role;
