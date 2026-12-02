begin;

create function public.academyos_admissions_conversion(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_role text,
 p_from date,p_through date,p_timezone text,p_grade text,p_campus text,p_unassigned boolean
) returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
 config jsonb;
 campus_ids text[];
 grade_order text[];
 cohort_start timestamptz;
 cohort_end timestamptz;
 stages constant text[]:=array['enquiry','applied','interaction','offered','fee_verified','admitted'];
begin
 select w.configuration into config from public.academyos_workspaces w where w.id=p_workspace and w.revision=p_revision;
 if not found then
  raise exception using errcode='40001',message='School assignments changed. Reload the conversion report.';
 end if;
 if public.academyos_approval_member(p_workspace,config,p_actor,p_role,p_member) is null then
  raise exception using errcode='42501',message='An active Principal or Director assignment is required.';
 end if;
 if p_from is null or p_through is null or not isfinite(p_from) or not isfinite(p_through)
  or p_from>p_through or p_from<date '0001-01-01' or p_timezone is null
  or p_through>(now() at time zone p_timezone)::date
  or p_unassigned is null or (p_unassigned and p_campus is not null) then
  raise exception using errcode='22023',message='Choose a valid enquiry date range and campus.';
 end if;

 campus_ids:=case when p_role='Director' then array(select c->>'id' from jsonb_array_elements(config->'campuses') c)
  else array(select public.academyos_approval_campuses(config,p_member)) end;
 if (p_unassigned and p_role<>'Director') or (p_campus is not null and not (p_campus=any(campus_ids))) then
  raise exception using errcode='42501',message='Choose a campus within your leadership assignment.';
 end if;

 grade_order:=array(select jsonb_array_elements_text(config->'academic'->'grades'));
 cohort_start:=p_from::timestamp at time zone p_timezone;
 cohort_end:=(p_through+1)::timestamp at time zone p_timezone;
 return (
  with campuses as materialized (
   select c->>'id' id,c->>'name' name from jsonb_array_elements(config->'campuses') c
  ), enrolled_sections as materialized (
   select c->>'id' id,nullif(c->>'campusId','') campus_id from jsonb_array_elements(config->'classes') c
  ), cohort as materialized (
   select a.id,a.grade,a.stage,o.status='issued' issued,coalesce(s.campus_id,o.campus_id) campus_id
   from public.academyos_admissions a
   left join public.academyos_admission_offers o on o.workspace_id=p_workspace and o.admission_id=a.id
   left join enrolled_sections s on s.id=a.enrolled_class_id and a.stage='admitted'
   where a.workspace_id=p_workspace and a.created_at>=cohort_start and a.created_at<cohort_end
    and (p_role='Director' or coalesce(s.campus_id,o.campus_id)=any(campus_ids))
  ), progressed as (
   select a.grade,a.campus_id,greatest(
    array_position(stages,a.stage),history.reached,case when a.issued then 4 else 1 end
   ) as reached
   from cohort a
   left join lateral (
    select max(array_position(stages,e.stage)) reached from public.academyos_admission_events e
    where e.admission_id=a.id
   ) history on true
   where (p_grade is null or a.grade=p_grade) and (p_campus is null or a.campus_id=p_campus)
    and (not p_unassigned or a.campus_id is null)
  ), rollup as materialized (
   select grade,campus_id,grouping(grade,campus_id) total,
    jsonb_build_object('enquiries',count(*),
     'applied',count(*) filter(where reached>=2),'interaction',count(*) filter(where reached>=3),
     'offered',count(*) filter(where reached>=4),'enrolled',count(*) filter(where reached>=6)) counts
   from progressed
   group by grouping sets((grade,campus_id),())
  ), grade_options as (
   select unnest(grade_order) grade union select distinct grade from cohort
  )
  select jsonb_build_object(
   'campusMissing',p_role='Principal' and cardinality(campus_ids)=0,
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id)
    from campuses c where c.id=any(campus_ids)),'[]'),
   'grades',coalesce((select jsonb_agg(g.grade order by array_position(grade_order,g.grade),g.grade) from grade_options g),'[]'),
   'totals',(select r.counts from rollup r where r.total=3),
   'campusRows',coalesce((
    select jsonb_agg(jsonb_build_object('grade',r.grade,'campusId',r.campus_id,'campus',coalesce(c.name,'Archived campus'),'counts',r.counts)
     order by c.name,r.campus_id,array_position(grade_order,r.grade),r.grade)
    from rollup r left join campuses c on c.id=r.campus_id where r.total=0 and r.campus_id is not null
   ),'[]'),
   'unassignedRows',case when p_role='Director' and p_campus is null then coalesce((
    select jsonb_agg(jsonb_build_object('grade',r.grade,'counts',r.counts)
     order by array_position(grade_order,r.grade),r.grade)
    from rollup r where r.total=0 and r.campus_id is null
   ),'[]') end
  )
 );
end;
$$;

revoke all on function public.academyos_admissions_conversion(uuid,integer,uuid,text,text,date,date,text,text,text,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_admissions_conversion(uuid,integer,uuid,text,text,date,date,text,text,text,boolean) to service_role;

notify pgrst,'reload schema';
commit;
