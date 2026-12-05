-- Database performance pass (DB side). Measured on DEV against qa-test-school and a 2,500-student scratch school;
-- numbers and method are in docs/DB-PERFORMANCE.md. Behaviour, signatures, owners, grants, SECURITY and
-- search_path settings are unchanged; every function below returns the same results as before.
--
-- 1. academyos_workspaces.configuration is stored uncompressed out of line. Every RPC reads the school
--    configuration and plpgsql keeps the toasted value, so each config->'x' re-read the whole value; with pglz
--    that meant decompressing it every time (0.2 ms per access at 300 KB). EXTERNAL storage cuts that to a plain
--    fetch (~0.08 ms) at the cost of ~6x more disk for this one column.
-- 2. Configuration helpers that run once per student/member row are plpgsql instead of LANGUAGE sql. A
--    non-inlinable SQL function (all of these have SET search_path) called per row of an outer query got slower
--    with every row: academyos_certificate_campus went from 0.7 ms to 9 ms per call at 800 rows, so a 2,500
--    student Medical Room summary hit the statement timeout. The plpgsql bodies are the same SELECT, run through
--    RETURN QUERY (set-returning) or as the first row of the query (scalar), with column names taking precedence
--    over OUT parameter names exactly as in SQL functions (#variable_conflict use_column).
-- 3. academyos_student_campus_ids(config) maps every student to the campus academyos_certificate_campus picks,
--    in one pass; whole-school scans use it instead of calling the per-student helper 2,500 times.
-- 4. Family notice audiences key each distinct grade once instead of three times per student.
-- 5. Missing indexes on foreign keys and on the purchase-history lookup.

-- 1. Configuration storage -------------------------------------------------------------------------------------
alter table public.academyos_workspaces alter column configuration set storage external;
-- Rewrite rows that are still compressed so they use the new storage now (the value is unchanged, so the
-- change-feed and custom-department triggers, which compare old and new configuration, do not fire).
update public.academyos_workspaces set configuration=configuration||'{}'::jsonb
where pg_column_compression(configuration) is not null;

-- 2. Per-row configuration helpers as plpgsql ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.academyos_approval_campuses(p_config jsonb, p_member text)
 RETURNS SETOF text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select campus.value->>'id' from jsonb_array_elements(p_config->'campuses') campus
  where campus.value->>'inChargeId'=p_member or (campus.value->'staffIds') ? p_member;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_certificate_campus(p_config jsonb, p_student text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 with possible as (
   select c.value as campus,
    exists(select 1 from jsonb_array_elements(coalesce(p_config->'classes','[]'::jsonb)) cls
     where cls.value->>'campusId'=c.value->>'id' and (cls.value->'studentIds') ? p_student) as by_class
   from jsonb_array_elements(p_config->'campuses') c
  ), ranked as (
   select p.campus,p.by_class,count(*) over (partition by p.by_class) as matches
   from possible p where p.by_class or (p.campus->'studentIds') ? p_student
  )
  select case when matches=1 then campus end from ranked order by by_class desc limit 1
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_department_asset_borrowers(p_config jsonb, p_campus text, p_kind text, p_query text, p_id text)
 RETURNS TABLE(id text, name text, reference text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select person->>'id',person->>'name',case when p_kind='student' then coalesce(person->>'admissionNo','') else coalesce(person->>'role','') end
  from jsonb_array_elements(case when p_kind='student' then p_config->'students' else p_config->'members' end) person
  where (p_id is null or person->>'id'=p_id) and (p_query='' or
    strpos(lower(person->>'name'),lower(p_query))>0 or
    (p_kind='student' and strpos(lower(coalesce(person->>'admissionNo','')),lower(p_query))>0))
   and case p_kind
    when 'student' then public.academyos_certificate_campus(p_config,person->>'id')->>'id'=p_campus
    when 'staff' then person->>'status'='Active' and exists(
     select 1 from jsonb_array_elements(p_config->'campuses') c where c->>'id'=p_campus
      and (c->>'inChargeId'=person->>'id' or (c->'staffIds') ? (person->>'id'))
    )
    else false
   end
  order by lower(person->>'name'),person->>'id' limit 25;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_facilities_campuses(p_school jsonb, p_member text, p_view text)
 RETURNS TABLE(id text, name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select c->>'id',c->>'name' from jsonb_array_elements(p_school->'campuses') c
  where p_view='summary'
   or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member
   or (p_view='mine' and exists(
    select 1 from jsonb_array_elements(coalesce(p_school->'classes','[]'::jsonb)) cls
     where cls->>'campusId'=c->>'id' and (cls->>'classTeacherId'=p_member or exists(
      select 1 from jsonb_array_elements(coalesce(cls->'subjectTeachers','[]'::jsonb)) t where t->>'memberId'=p_member
     ))
   ));
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_approval_member(p_workspace uuid, p_config jsonb, p_actor uuid, p_role text, p_member text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select member.value
  from jsonb_array_elements(p_config->'members') member
  cross join lateral (select exists(
    select 1 from public.academyos_invitations i where i.workspace_id=p_workspace and i.user_id=p_actor
     and i.member_id=p_member and i.email=lower(member.value->>'email') and i.status='accepted'
  )) linked(accepted)
  where p_role in ('Principal','Director') and member.value->>'id'=p_member and member.value->>'status'='Active'
  and ((linked.accepted and member.value->>'role'=p_role) or (
   p_role='Director' and (linked.accepted or exists(select 1 from public.academyos_workspaces where id=p_workspace and owner_id=p_actor))
   and exists(select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]'::jsonb)) assignment
    where assignment.value->>'memberId'=p_member and assignment.value->>'userId'=p_actor::text and assignment.value->'roles' ? p_role)
  ))
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_student_leave_class(p_config jsonb, p_student text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select c.value
   from jsonb_array_elements(coalesce(p_config->'classes','[]')) with ordinality c(value,position)
   where c.value->'studentIds' ? p_student
   order by c.position limit 1
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_hr_approved_leave_on(p_workspace uuid, p_config jsonb, p_day date)
 RETURNS TABLE(member_id text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select distinct r.member_id
  from public.academyos_hr_leave_requests r
  where r.workspace_id=p_workspace and r.status='approved' and r.starts_on<=p_day and r.ends_on>=p_day
   and (p_config->'academic'->'week') ? (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from p_day)::integer]
   and not exists(select 1 from jsonb_array_elements(p_config->'academic'->'holidays') h where h->>'date'=p_day::text);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_student_register_roster(p_config jsonb, p_campuses text[], p_students text[] DEFAULT NULL::text[])
 RETURNS TABLE(student_id text, student_name text, admission_no text, grade text, class_name text, campus_id text, campus_name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 with campuses as materialized (
   select c->>'id' id,c->>'name' name,c->'studentIds' roster from jsonb_array_elements(p_config->'campuses') c
  ), classes as materialized (
   select item.id,campuses.id campus_id,
    nullif(concat_ws(' ',nullif(btrim(c->>'grade'),''),nullif(btrim(c->>'section'),''),nullif(btrim(c->>'stream'),'')),'') class_name
   from jsonb_array_elements(p_config->'classes') c
   join campuses on campuses.id=c->>'campusId'
   cross join lateral jsonb_array_elements_text(c->'studentIds') item(id)
   where p_students is null or item.id=any(p_students)
  ), locations as (
   select id,campus_id,class_name from classes
   union all
   select item.id,campuses.id,null::text
   from campuses cross join lateral jsonb_array_elements_text(campuses.roster) item(id)
   where (p_students is null or item.id=any(p_students)) and not exists(select 1 from classes where classes.id=item.id)
  ), resolved as (
   select id,max(campus_id) campus_id,max(class_name) class_name
   from locations group by id having count(distinct campus_id)=1
  )
  select s->>'id',s->>'name',s->>'admissionNo',s->>'grade',r.class_name,c.id,c.name
  from jsonb_array_elements(p_config->'students') s
  join resolved r on r.id=s->>'id' join campuses c on c.id=r.campus_id
  where c.id=any(p_campuses) and nullif(btrim(s->>'admissionNo'),'') is not null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_ptm_active_teacher(p_workspace uuid, p_config jsonb, p_member text, p_user uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select exists(
   select 1 from jsonb_array_elements(p_config->'members') m
   join public.academyos_workspaces w on w.id=p_workspace
   cross join lateral (select exists(
    select 1 from public.academyos_invitations i
    where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_user
     and i.status='accepted' and i.email=lower(m->>'email')
   ) as linked) access
   where m->>'id'=p_member and m->>'status'='Active' and (
    (access.linked and m->>'role'='Teacher') or (
     (access.linked or w.owner_id=p_user) and exists(
      select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]')) a
      where a->>'memberId'=p_member and a->>'userId'=p_user::text and a->'roles' ? 'Teacher'
     )
    )
   )
  )
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_visitor_campuses(p_config jsonb, p_member text)
 RETURNS TABLE(id text, name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select c->>'id',c->>'name' from jsonb_array_elements(p_config->'campuses') c
  where c->>'id' in (select public.academyos_approval_campuses(p_config,p_member));
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_family_invite_eligible(p_config jsonb, p_student text, p_role text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select exists (
   select 1 from jsonb_array_elements(p_config->'students') s where s->>'id'=p_student and (
    (p_role='guardian' and p_config#>>'{brand,parentPortal}'='true') or
    (p_role='student' and p_config#>>'{brand,studentPortal}'='true' and
     (substring(lower(btrim(s->>'grade')) from '^(?:(?:grade|class|std[.]?|year)[[:space:]]+)?([1-9]|1[0-2])$'))::int>=
      coalesce(nullif(p_config#>>'{brand,studentPortalMinGrade}','')::int,6))
   )
  )
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_counselling_caseload(p_school academyos_workspaces, p_actor uuid, p_member text)
 RETURNS TABLE(student_id text, student_name text, campus_id text, student_reference text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select c.student_id,s.value->>'name',c.campus_id,nullif(s.value->>'admissionNo','')
  from public.academyos_counselling_cases c
  join jsonb_array_elements(p_school.configuration->'students') s on s.value->>'id'=c.student_id
  where c.workspace_id=p_school.id and c.counsellor_actor_id=p_actor and c.counsellor_member_id=p_member
   and c.campus_id in (select public.academyos_approval_campuses(p_school.configuration,p_member))
   and c.campus_id=public.academyos_certificate_campus(p_school.configuration,c.student_id)->>'id';
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_counselling_teacher_roster(p_config jsonb, p_member text)
 RETURNS TABLE(class_id text, student_id text, student_name text, campus_id text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select c.value->>'id',s.value->>'id',s.value->>'name',c.value->>'campusId'
  from jsonb_array_elements(p_config->'classes') c
  join jsonb_array_elements(p_config->'students') s on c.value->'studentIds' ? (s.value->>'id')
  where (c.value->>'classTeacherId'=p_member or exists(
   select 1 from jsonb_array_elements(coalesce(c.value->'subjectTeachers','[]'::jsonb)) t where t.value->>'memberId'=p_member
  )) and (c.value->>'campusId')=public.academyos_certificate_campus(p_config,s.value->>'id')->>'id';
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_career_guidance_roster(p_school academyos_workspaces, p_actor uuid, p_member text)
 RETURNS TABLE(class_id text, class_name text, grade smallint, campus_id text, student_id text, student_name text, student_reference text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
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
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_counselling_roles(p_school academyos_workspaces, p_role text, p_member text DEFAULT NULL::text)
 RETURNS TABLE(member_id text, actor_id uuid, member_name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select distinct m.value->>'id',i.user_id,m.value->>'name'
  from jsonb_array_elements(p_school.configuration->'members') m
  join public.academyos_invitations i on i.workspace_id=p_school.id
   and i.member_id=m.value->>'id' and i.email=lower(m.value->>'email')
   and i.status='accepted' and i.user_id is not null
  where m.value->>'status'='Active' and (p_member is null or m.value->>'id'=p_member)
   and (m.value->>'role'=p_role or exists(
    select 1 from jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
    where a.value->>'memberId'=i.member_id and a.value->>'userId'=i.user_id::text and a.value->'roles' ? p_role
   ))
  union
  select m.value->>'id',p_school.owner_id,m.value->>'name'
  from jsonb_array_elements(p_school.configuration->'members') m
  join jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
   on a.value->>'memberId'=m.value->>'id'
  where m.value->>'status'='Active' and (p_member is null or m.value->>'id'=p_member)
   and a.value->>'userId'=p_school.owner_id::text and a.value->'roles' ? p_role;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_facilities_assignees(p_workspace uuid, p_school jsonb, p_campus text)
 RETURNS TABLE(id text, name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select m->>'id',m->>'name' from jsonb_array_elements(p_school->'members') m
  where m->>'status'='Active' and (
   exists(
    select 1 from public.academyos_invitations i
     where i.workspace_id=p_workspace and i.member_id=m->>'id' and i.email=lower(m->>'email')
      and i.status='accepted' and i.user_id is not null and (
       m->>'role'='Facilities & Stores' or exists(
        select 1 from jsonb_array_elements(coalesce(p_school->'roleAssignments','[]'::jsonb)) r
         where r->>'memberId'=m->>'id' and r->>'userId'=i.user_id::text and (r->'roles') ? 'Facilities & Stores'
       )
      )
   ) or exists(
    select 1 from public.academyos_workspaces w
    cross join jsonb_array_elements(coalesce(p_school->'roleAssignments','[]'::jsonb)) r
    where w.id=p_workspace and r->>'memberId'=m->>'id' and r->>'userId'=w.owner_id::text and (r->'roles') ? 'Facilities & Stores'
   )
  ) and exists(
    select 1 from public.academyos_facilities_campuses(p_school,m->>'id','facilities') c where c.id=p_campus
   );
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_marks_roster(p_configuration jsonb, p_class text)
 RETURNS TABLE(student_id text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select distinct student.value->>'id' from jsonb_array_elements(p_configuration->'students') student
  join (
   select roster.value
   from jsonb_array_elements(p_configuration->'classes') cls
   cross join lateral jsonb_array_elements_text(cls.value->'studentIds') roster
   where cls.value->>'id' = p_class
  ) ids on student.value->>'id' = ids.value;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_it_staff(p_school academyos_workspaces)
 RETURNS TABLE(member_id text, actor_id uuid, member_name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select distinct m.value->>'id',i.user_id,m.value->>'name'
  from jsonb_array_elements(p_school.configuration->'members') m
  join public.academyos_invitations i on i.workspace_id=p_school.id
   and i.member_id=m.value->>'id' and i.email=lower(m.value->>'email')
   and i.status='accepted' and i.user_id is not null
  where m.value->>'status'='Active' and (m.value->>'role'='School IT' or exists(
   select 1 from jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
   where a.value->>'memberId'=i.member_id and a.value->>'userId'=i.user_id::text and a.value->'roles' ? 'School IT'
  ))
  union
  select m.value->>'id',p_school.owner_id,m.value->>'name'
  from jsonb_array_elements(p_school.configuration->'members') m
  join jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
   on a.value->>'memberId'=m.value->>'id'
  where m.value->>'status'='Active' and a.value->>'userId'=p_school.owner_id::text and a.value->'roles' ? 'School IT';
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_department_notice_staff(p_workspace uuid, p_config jsonb, p_department text, p_member text DEFAULT NULL::text)
 RETURNS TABLE(member_id text, user_id uuid, recipient_name text, recipient_email text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select m->>'id',identity.user_id,coalesce(nullif(btrim(m->>'name'),''),m->>'email'),lower(m->>'email')
  from jsonb_array_elements(p_config->'members') m
  join public.academyos_workspaces w on w.id=p_workspace
  left join public.academyos_invitations i on i.workspace_id=w.id
   and i.member_id=m->>'id' and i.email=lower(m->>'email') and i.status='accepted'
  cross join lateral (select coalesce(i.user_id,w.owner_id) as user_id) identity
  where m->>'departmentId'=p_department and m->>'status'='Active'
   and (p_member is null or m->>'id'=p_member)
   and ((i.user_id is not null and m->>'role'<>'School Admin') or exists(
    select 1 from jsonb_array_elements(coalesce(p_config->'roleAssignments','[]')) assignment
    where assignment->>'memberId'=m->>'id' and assignment->>'userId'=identity.user_id::text
     and jsonb_array_length(assignment->'roles')>0
   ));
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_safeguarding_leads(p_school academyos_workspaces, p_reporter uuid, p_campus text)
 RETURNS TABLE(member_id text, actor_id uuid, member_name text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 with roles as materialized (
   select * from public.academyos_counselling_roles(p_school,'Safeguarding Lead')
  ), eligible as (
   select member_id from roles group by member_id having count(*)=1
  )
  select r.member_id,r.actor_id,r.member_name
  from roles r join eligible e using(member_id)
  where r.actor_id<>p_reporter and p_campus in (select public.academyos_approval_campuses(p_school.configuration,r.member_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_safeguarding_visible(p_school academyos_workspaces, p_actor uuid, p_member text, p_role text, p_id uuid)
 RETURNS SETOF academyos_safeguarding_escalations
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select e.* from public.academyos_safeguarding_escalations e
  where e.workspace_id=p_school.id and (p_id is null or e.id=p_id)
   and e.campus_id in (select public.academyos_approval_campuses(p_school.configuration,p_member))
   and exists(select 1 from jsonb_array_elements(p_school.configuration->'students') s where s->>'id'=e.student_id)
   and e.campus_id=public.academyos_certificate_campus(p_school.configuration,e.student_id)->>'id'
   and (
    (p_role='Safeguarding Lead' and e.lead_actor_id=p_actor and e.lead_member_id=p_member)
    or (p_role='Counsellor' and e.counsellor_actor_id=p_actor and e.counsellor_member_id=p_member
     and exists(select 1 from public.academyos_counselling_cases c
      where c.workspace_id=p_school.id and c.student_id=e.student_id and c.campus_id=e.campus_id
       and c.counsellor_actor_id=p_actor and c.counsellor_member_id=p_member))
   );
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_fitness_class(p_school jsonb, p_campus text, p_class text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select c from jsonb_array_elements(coalesce(p_school->'classes','[]'::jsonb)) c
  where c->>'id'=p_class and c->>'campusId'=p_campus
 ) q(v) limit 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_calendar_permission_classes(p_config jsonb, p_campus text)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 select c from jsonb_array_elements(coalesce(p_config->'classes','[]')) c
  where p_campus is null or c->>'campusId'=p_campus;
end;
$function$;

CREATE OR REPLACE FUNCTION public.academyos_medical_camp_attendance_open(p_school jsonb, p_camp academyos_medical_camps)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 -- First row of the query, or null when there is none (same as the LANGUAGE sql version).
 return (select q.v from (
 select p_camp.status='scheduled' and p_camp.camp_on+p_camp.starts_at<=
    (statement_timestamp() at time zone
     coalesce((select name from public.academyos_timezone_names where name=p_school->'school'->>'timezone'),'UTC'))
 ) q(v) limit 1);
end;
$function$;


CREATE OR REPLACE FUNCTION public.academyos_family_notice_audiences(p_workspace uuid, p_config jsonb)
 RETURNS TABLE(kind text, key text, label text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
 return query
 with campuses as (
   select c->>'id' as id,c->>'name' as name from jsonb_array_elements(p_config->'campuses') c
  ), sections as (
   select c->>'id' as id,c->>'grade' as grade,c->>'section' as section,c->>'campusId' as campus_id
   from jsonb_array_elements(coalesce(p_config->'classes','[]')) c
  ), grades as (
   select grade from sections
   union all select s->>'grade' from jsonb_array_elements(p_config->'students') s
  ), distinct_grades as materialized (
   -- Materialized so the key filters below run once per distinct grade, not once per student.
   select distinct grade from grades
  ), grade_options as (
   select public.academyos_notice_grade_key(grade) as key,min(btrim(grade)) as label
   from distinct_grades group by 1
  )
  select 'school',null,'Whole school'
  union all select 'campus',id,name from campuses
  union all select 'grade',key,case when key ~ '^([1-9]|1[0-2])$' then 'Class '||key else label end
   from grade_options where key<>'' and length(key)<=64 and key !~ '[[:cntrl:]]'
  union all select 'section',s.id,concat_ws(' · ',btrim(concat_ws(' ',s.grade,s.section)),c.name)
   from sections s left join campuses c on c.id=s.campus_id
  union all select 'group',g.id::text,concat_ws(' · ',g.title,d->>'name',c.name)
   from public.academyos_custom_department_records g
   join campuses c on c.id=g.campus_id
   join jsonb_array_elements(coalesce(p_config->'departments','[]')) d on d->>'id'=g.department_id
    and d->>'templateId'='custom' and (d->'customTools') ? 'roster'
   where g.workspace_id=p_workspace and g.tool='roster' and g.status='active';
end;
$function$;


-- 3. One-pass student -> campus mapping and the whole-school scans that use it ----------------------------------
create or replace function public.academyos_student_campus_ids(p_config jsonb)
returns table(student_id text, campus_id text)
language plpgsql stable set search_path='' as $function$
-- Every student's campus id in one pass, identical to academyos_certificate_campus(p_config, student)->>'id'
-- for each student: a campus is chosen through the classes that list the student when there is exactly one
-- such campus; otherwise through campus.studentIds when exactly one campus lists the student; otherwise null.
-- Students that no class or campus lists are omitted (their campus is null). Returns ids, not the campus
-- objects, because each campus object carries the full studentIds/staffIds lists.
#variable_conflict use_column
begin
 return query
 with campuses as (
  select c.value as campus,c.value->>'id' as id,c.ordinality as ord
  from jsonb_array_elements(p_config->'campuses') with ordinality c
 ), class_students as (
  -- Same membership test as (cls->'studentIds') ? student: string array elements, object keys, or a string scalar.
  select distinct cls.value->>'campusId' as campus_id,m.sid
  from jsonb_array_elements(coalesce(p_config->'classes','[]'::jsonb)) cls
  cross join lateral (
   select e.value#>>'{}' from jsonb_array_elements(case jsonb_typeof(cls.value->'studentIds') when 'array' then cls.value->'studentIds' end) e
    where jsonb_typeof(e.value)='string'
   union select k from jsonb_object_keys(case jsonb_typeof(cls.value->'studentIds') when 'object' then cls.value->'studentIds' end) k
   union select cls.value->'studentIds'#>>'{}' where jsonb_typeof(cls.value->'studentIds')='string'
  ) m(sid)
  where m.sid is not null
 ), direct_students as (
  select c.ord,m.sid
  from campuses c
  cross join lateral (
   select e.value#>>'{}' from jsonb_array_elements(case jsonb_typeof(c.campus->'studentIds') when 'array' then c.campus->'studentIds' end) e
    where jsonb_typeof(e.value)='string'
   union select k from jsonb_object_keys(case jsonb_typeof(c.campus->'studentIds') when 'object' then c.campus->'studentIds' end) k
   union select c.campus->'studentIds'#>>'{}' where jsonb_typeof(c.campus->'studentIds')='string'
  ) m(sid)
  where m.sid is not null
 ), hits as (
  -- One row per (student, campus element), flagged when a class at that campus lists the student.
  select x.sid,x.ord,bool_or(x.by_class) as by_class
  from (
   select s.sid,c.ord,true as by_class from campuses c join class_students s on s.campus_id=c.id
   union all
   select d.sid,d.ord,false from direct_students d
  ) x
  group by x.sid,x.ord
 ), ranked as (
  select h.sid,h.ord,h.by_class,
   count(*) over (partition by h.sid,h.by_class) as matches,
   row_number() over (partition by h.sid order by h.by_class desc,h.ord) as rn
  from hits h
 )
 select r.sid,case when r.matches=1 then c.id end
 from ranked r join campuses c on c.ord=r.ord
 where r.rn=1;
end;
$function$;
revoke all on function public.academyos_student_campus_ids(jsonb) from public,anon,authenticated;
grant execute on function public.academyos_student_campus_ids(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.academyos_medical_emergency_contact_summary(p_workspace uuid, p_revision integer, p_actor uuid, p_member text, p_campus text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 school jsonb;
 campuses text[];
 student_count integer;
 verified_count integer;
 active_care_student_count integer;
begin
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 select coalesce(array_agg(distinct c.id order by c.id),'{}'::text[]) into campuses
 from public.academyos_approval_campuses(school,p_member) c(id)
 where p_campus is null or c.id=p_campus;
 if p_campus is not null and cardinality(campuses)=0 then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;

 if cardinality(campuses)=0 then
  student_count:=0;
  verified_count:=0;
  active_care_student_count:=0;
 else
  with student_campuses as materialized (
   -- One pass over the configuration instead of academyos_certificate_campus per student (same campus per student).
   select s.id,map.campus_id
   from (select distinct value->>'id' as id from jsonb_array_elements(school->'students')) s
   left join public.academyos_student_campus_ids(school) map on map.student_id=s.id
  )
  select count(*),
   count(*) filter (where exists (
    select 1 from jsonb_array_elements(h.emergency_contacts) c
    where jsonb_typeof(c.value->'verifiedAt')='string'
   )),
   count(*) filter (where exists (
    select 1 from public.academyos_care_alerts a
    where a.workspace_id=p_workspace and a.campus_id=s.campus_id and a.student_id=s.id and a.withdrawn_at is null
   ))
  into student_count,verified_count,active_care_student_count
  from student_campuses s left join public.academyos_health_profiles h
   on h.workspace_id=p_workspace and h.student_id=s.id
  where s.campus_id=any(campuses);
 end if;

 insert into public.academyos_emergency_contact_summary_audit(
  workspace_id,actor_id,member_id,campus_ids,student_count,verified_count,active_care_student_count
 ) values(p_workspace,p_actor,p_member,campuses,student_count,verified_count,active_care_student_count);
 if not found then raise exception 'Could not audit Medical Room student summary access'; end if;
 return jsonb_build_object('studentCount',student_count,'verifiedCount',verified_count,'activeCareStudentCount',active_care_student_count);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.academyos_medical_leadership_summary(p_workspace uuid, p_revision integer, p_actor uuid, p_member text, p_role text, p_campus text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  select name from public.academyos_timezone_names where name=school->'school'->>'timezone'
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
  -- One pass over the configuration instead of academyos_certificate_campus per student (same campus per student).
  select s.id,map.campus_id
  from (select distinct value->>'id' as id from jsonb_array_elements(school->'students')) s
  left join public.academyos_student_campus_ids(school) map on map.student_id=s.id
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
$function$
;

CREATE OR REPLACE FUNCTION public.academyos_find_canteen_order_students(p_workspace uuid, p_revision integer, p_actor uuid, p_member text, p_campus text, p_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  config jsonb:=public.academyos_canteen_allergen_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  query text:=lower(btrim(p_query));
  result jsonb;
  student_ids text[];
begin
  if query is null or length(query) not between 2 and 100 or query ~ '[[:cntrl:]]' then
    raise exception using errcode='22023',message='Enter at least two characters to find a student.';
  end if;
  -- Campus ids for the whole school in one pass (same result as academyos_certificate_campus per student).
  with campus_students as materialized (
    select m.student_id from public.academyos_student_campus_ids(config) m where m.campus_id=p_campus
  ), found_students as (
    select s->>'id' as id,s->>'name' as name,s->>'admissionNo' as reference
    from jsonb_array_elements(config->'students') s
    where (strpos(lower(s->>'name'),query)>0 or strpos(lower(s->>'admissionNo'),query)>0)
      and s->>'id' in (select c.student_id from campus_students c)
    order by lower(s->>'name'),s->>'id' limit 12
  )
  select coalesce(jsonb_agg(to_jsonb(found_students) order by lower(name),id),'[]'),
    coalesce(array_agg(id order by id),array[]::text[])
  into result,student_ids from found_students;

  insert into public.academyos_canteen_allergen_access_log(workspace_id,campus_id,actor_id,purpose,student_ids)
  values(p_workspace,p_campus,p_actor,'student_lookup',student_ids);
  return result;
end;
$function$
;

-- 5. Indexes -------------------------------------------------------------------------------------------------------
-- Purchase history: academyos_read_purchases looks up the events of every listed purchase, which scanned the
-- whole events table (all schools) once per purchase. Also covers the purchase_id foreign key.
create index if not exists academyos_store_purchase_events_purchase
 on public.academyos_store_purchase_events (purchase_id, created_at);
-- Foreign keys whose child side had no usable index: deleting or re-keying the parent row (a family link, an
-- ensemble, a rehearsal, a timetable period, lab equipment, a whole school) scanned the child table.
create index if not exists academyos_family_notice_receipts_link
 on public.academyos_family_notice_receipts (link_id);
create index if not exists academyos_vaccination_consents_guardian_link
 on public.academyos_vaccination_consents (guardian_link_id);
create index if not exists academyos_arts_performance_links_ensemble
 on public.academyos_arts_performance_links (workspace_id, ensemble_id) where ensemble_id is not null;
create index if not exists academyos_arts_performance_links_rehearsal
 on public.academyos_arts_performance_links (rehearsal_id) where rehearsal_id is not null;
create index if not exists academyos_director_attendance_views_period
 on public.academyos_director_attendance_views (period_id) where period_id is not null;
create index if not exists academyos_lab_restocks_equipment
 on public.academyos_lab_restocks (workspace_id, room_id, equipment_id);
create index if not exists academyos_medical_leadership_summary_audit_school
 on public.academyos_medical_leadership_summary_audit (workspace_id);
create index if not exists academyos_emergency_contact_summary_audit_school
 on public.academyos_emergency_contact_summary_audit (workspace_id);
