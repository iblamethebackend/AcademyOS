CREATE OR REPLACE FUNCTION pg_temp.old_academyos_approval_campuses(p_config jsonb, p_member text)
 RETURNS SETOF text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select campus.value->>'id' from jsonb_array_elements(p_config->'campuses') campus
 where campus.value->>'inChargeId'=p_member or (campus.value->'staffIds') ? p_member;
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_approval_member(p_workspace uuid, p_config jsonb, p_actor uuid, p_role text, p_member text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
 ));
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_certificate_campus(p_config jsonb, p_student text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_department_asset_borrowers(p_config jsonb, p_campus text, p_kind text, p_query text, p_id text)
 RETURNS TABLE(id text, name text, reference text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_facilities_campuses(p_school jsonb, p_member text, p_view text)
 RETURNS TABLE(id text, name text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select c->>'id',c->>'name' from jsonb_array_elements(p_school->'campuses') c
 where p_view='summary'
  or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member
  or (p_view='mine' and exists(
   select 1 from jsonb_array_elements(coalesce(p_school->'classes','[]'::jsonb)) cls
    where cls->>'campusId'=c->>'id' and (cls->>'classTeacherId'=p_member or exists(
     select 1 from jsonb_array_elements(coalesce(cls->'subjectTeachers','[]'::jsonb)) t where t->>'memberId'=p_member
    ))
  ));
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_family_invite_eligible(p_config jsonb, p_student text, p_role text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists (
  select 1 from jsonb_array_elements(p_config->'students') s where s->>'id'=p_student and (
   (p_role='guardian' and p_config#>>'{brand,parentPortal}'='true') or
   (p_role='student' and p_config#>>'{brand,studentPortal}'='true' and
    (substring(lower(btrim(s->>'grade')) from '^(?:(?:grade|class|std[.]?|year)[[:space:]]+)?([1-9]|1[0-2])$'))::int>=
     coalesce(nullif(p_config#>>'{brand,studentPortalMinGrade}','')::int,6))
  )
 );
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_hr_approved_leave_on(p_workspace uuid, p_config jsonb, p_day date)
 RETURNS TABLE(member_id text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select distinct r.member_id
 from public.academyos_hr_leave_requests r
 where r.workspace_id=p_workspace and r.status='approved' and r.starts_on<=p_day and r.ends_on>=p_day
  and (p_config->'academic'->'week') ? (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from p_day)::integer]
  and not exists(select 1 from jsonb_array_elements(p_config->'academic'->'holidays') h where h->>'date'=p_day::text);
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_notice_grade_key(p_grade text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
 select regexp_replace(
  lower(btrim(regexp_replace(p_grade,'[[:space:]]+',' ','g'))),
  '^(?:class|grade|std\.?|year) ([1-9]|1[0-2])$','\1'
 );
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_ptm_active_teacher(p_workspace uuid, p_config jsonb, p_member text, p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
 );
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_student_leave_class(p_config jsonb, p_student text)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select c.value
  from jsonb_array_elements(coalesce(p_config->'classes','[]')) with ordinality c(value,position)
  where c.value->'studentIds' ? p_student
  order by c.position limit 1;
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_student_register_roster(p_config jsonb, p_campuses text[], p_students text[] DEFAULT NULL::text[])
 RETURNS TABLE(student_id text, student_name text, admission_no text, grade text, class_name text, campus_id text, campus_name text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION pg_temp.old_academyos_visitor_campuses(p_config jsonb, p_member text)
 RETURNS TABLE(id text, name text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select c->>'id',c->>'name' from jsonb_array_elements(p_config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(p_config,p_member));
$function$
;
