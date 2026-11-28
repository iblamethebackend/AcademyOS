begin;

create function public.academyos_medical_camp_consent_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_status text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 result jsonb;
begin
 if p_status is null or p_status not in ('all','pending','approved','declined')
    or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid consent filter and page.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' or camp.status<>'scheduled' then
  raise exception using errcode='40001',message='This vaccination register is unavailable. Refresh the camp schedule.';
 end if;

 -- Starting from the campus roster includes students with no attendance or guardian response.
 with roster as (
  select s->>'id' as id,s->>'name' as name,coalesce(s->>'admissionNo','') as reference,
   public.academyos_vaccination_consent_status(camp,s->>'id') as status
  from jsonb_array_elements(school->'students') s
  where public.academyos_certificate_campus(school,s->>'id')->>'id'=camp.campus_id
 ), page as materialized (
  select * from roster where p_status='all' or status=p_status
  order by lower(name),id limit 21 offset p_page::bigint*20
 ), visible as materialized (
  select * from page order by lower(name),id limit 20
 ), logged as (
  insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,purpose,status)
  select camp.id,camp.revision,id,p_actor,'staff_read',status from visible
  returning student_id
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(to_jsonb(v) order by lower(v.name),v.id),'[]'::jsonb),
  'hasMore',(select count(*)>20 from page)) into result
 from visible v join logged l on l.student_id=v.id;
 return result;
end;
$$;

revoke all on function public.academyos_medical_camp_consent_register(uuid,integer,uuid,text,text,uuid,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_consent_register(uuid,integer,uuid,text,text,uuid,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
