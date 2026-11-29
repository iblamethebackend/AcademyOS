begin;

-- Previous reads did not disclose a care-alert count, so their new audit column stays NULL.
alter table public.academyos_emergency_contact_summary_audit
 add column active_care_student_count integer check (active_care_student_count between 0 and student_count);

create or replace function public.academyos_medical_emergency_contact_summary(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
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
   select s.id,public.academyos_certificate_campus(school,s.id)->>'id' as campus_id
   from (select distinct value->>'id' as id from jsonb_array_elements(school->'students')) s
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
$$;

notify pgrst,'reload schema';
commit;
