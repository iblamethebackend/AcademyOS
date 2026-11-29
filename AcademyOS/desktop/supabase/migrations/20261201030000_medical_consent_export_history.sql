begin;

alter table public.academyos_vaccination_consent_exports add column exporter_name text;
create index academyos_consent_exports_camp_time
 on public.academyos_vaccination_consent_exports(workspace_id,campus_id,camp_id,exported_at desc,id desc);

-- Older exports have the actor and member IDs. Resolve a name only with a matching account binding.
update public.academyos_vaccination_consent_exports e
set exporter_name=nullif(btrim(m->>'name'),'')
from public.academyos_workspaces w cross join lateral jsonb_array_elements(w.configuration->'members') m
where w.id=e.workspace_id and m->>'id'=e.member_id and (
 exists (
  select 1 from public.academyos_invitations i where i.workspace_id=e.workspace_id
  and i.user_id=e.actor_id and i.member_id=e.member_id and i.email=lower(m->>'email') and i.status='accepted'
 ) or (w.owner_id=e.actor_id and exists (
  select 1 from jsonb_array_elements(w.configuration->'roleAssignments') a
  where a->>'memberId'=e.member_id and a->>'userId'=e.actor_id::text
 ))
);

create or replace function public.academyos_export_medical_camp_consent(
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
 insert into public.academyos_vaccination_consent_exports(workspace_id,campus_id,camp_id,camp_revision,actor_id,member_id,exporter_name)
 values(camp.workspace_id,camp.campus_id,camp.id,camp.revision,p_actor,p_member,
  (select nullif(btrim(m->>'name'),'') from jsonb_array_elements(school->'members') m where m->>'id'=p_member limit 1)) returning id into export_key;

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

create table public.academyos_vaccination_export_history_reads (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 campus_id text not null,
 camp_id uuid not null,
 actor_id uuid not null,
 member_id text not null,
 page integer not null,
 export_ids uuid[] not null,
 read_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_vaccination_export_history_reads enable row level security;
revoke all on public.academyos_vaccination_export_history_reads from public,anon,authenticated,service_role;

create function public.academyos_medical_camp_export_history(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 records jsonb;
 disclosed uuid[];
 has_more boolean;
begin
 if p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid history page.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='Export history is available for vaccination camps.';
 end if;

 with candidates as materialized (
  select e.id,e.exporter_name,e.member_id,e.exported_at from public.academyos_vaccination_consent_exports e
  where e.workspace_id=p_workspace and e.campus_id=p_campus and e.camp_id=p_camp
  order by e.exported_at desc,e.id desc limit 21 offset p_page*20
 ), visible as (
  select * from candidates order by exported_at desc,id desc limit 20
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',v.id,'exporter',coalesce(v.exporter_name,'Staff ID '||v.member_id),'exportedAt',v.exported_at,
  'students',(select count(*) from public.academyos_vaccination_consent_audit a where a.export_id=v.id)
 ) order by v.exported_at desc,v.id desc),'[]'::jsonb),
 coalesce(array_agg(v.id order by v.exported_at desc,v.id desc),'{}'::uuid[]),
 (select count(*)>20 from candidates)
 into records,disclosed,has_more from visible v;

 insert into public.academyos_vaccination_export_history_reads(workspace_id,campus_id,camp_id,actor_id,member_id,page,export_ids)
 values(p_workspace,p_campus,p_camp,p_actor,p_member,p_page,disclosed);
 if not found then raise exception 'Could not log export history access'; end if;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;
revoke all on function public.academyos_medical_camp_export_history(uuid,integer,uuid,text,text,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_export_history(uuid,integer,uuid,text,text,uuid,integer) to service_role;

notify pgrst,'reload schema';
commit;
