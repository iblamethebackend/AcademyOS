begin;

create table public.academyos_vaccination_consent_exports (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 campus_id text not null,
 camp_id uuid not null,
 camp_revision integer not null,
 actor_id uuid not null,
 member_id text not null,
 exported_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_vaccination_consent_exports enable row level security;
revoke all on public.academyos_vaccination_consent_exports from public,anon,authenticated,service_role;

alter table public.academyos_vaccination_consent_audit add column export_id uuid
 references public.academyos_vaccination_consent_exports(id);
create index academyos_vaccination_consent_audit_export
 on public.academyos_vaccination_consent_audit(export_id) where export_id is not null;

create function public.academyos_export_medical_camp_consent(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 export_key uuid;
 records jsonb;
begin
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' or camp.status<>'scheduled' then
  raise exception using errcode='40001',message='This vaccination register is unavailable. Refresh the camp schedule.';
 end if;

 -- An empty register is also an export. Both audit levels commit with the same snapshot of the roster.
 insert into public.academyos_vaccination_consent_exports(workspace_id,campus_id,camp_id,camp_revision,actor_id,member_id)
 values(camp.workspace_id,camp.campus_id,camp.id,camp.revision,p_actor,p_member) returning id into export_key;

 with roster as materialized (
  select s->>'id' as id,s->>'name' as name,coalesce(s->>'admissionNo','') as reference,
   public.academyos_vaccination_consent_status(camp,s->>'id') as status
  from jsonb_array_elements(school->'students') s
  where public.academyos_certificate_campus(school,s->>'id')->>'id'=camp.campus_id
 ), logged as (
  insert into public.academyos_vaccination_consent_audit(camp_id,camp_revision,student_id,actor_id,purpose,status,export_id)
  select camp.id,camp.revision,id,p_actor,'staff_read',status,export_key from roster
  returning student_id,status
 )
 select coalesce(jsonb_agg(jsonb_build_object('name',r.name,'reference',r.reference,'status',l.status)
   order by lower(r.name),r.id),'[]'::jsonb) into records
 from roster r join logged l on l.student_id=r.id;
 return records;
end;
$$;
revoke all on function public.academyos_export_medical_camp_consent(uuid,integer,uuid,text,text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_export_medical_camp_consent(uuid,integer,uuid,text,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
