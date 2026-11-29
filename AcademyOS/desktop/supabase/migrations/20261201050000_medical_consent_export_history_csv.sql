begin;

alter table public.academyos_vaccination_export_history_reads
 alter column page drop not null,
 add column action text not null default 'view',
 add constraint academyos_history_audit_action_page check (
  (action='view' and page is not null) or (action='csv_export' and page is null)
 );

-- Older callers omit p_csv and continue to receive the same paginated history.
drop function public.academyos_medical_camp_export_history(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid);
create function public.academyos_medical_camp_export_history(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_page integer,
 p_from date default null,p_through date default null,p_exporter uuid default null,p_csv boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 camp public.academyos_medical_camps;
 zone text;
 starts_at timestamptz;
 ends_before timestamptz;
 records jsonb;
 disclosed uuid[];
 has_more boolean;
 exporters jsonb;
 option_sources uuid[];
 -- A NULL limit selects every matching export, including rows beyond the displayed page.
 page_size integer:=case when p_csv then null else 20 end;
begin
 if p_csv is null or (p_csv and p_page is not null)
    or (not p_csv and (p_page is null or p_page not between 0 and 10000)) then
  raise exception using errcode='22023',message='Choose a valid history page.';
 end if;
 if p_from>p_through or p_from not between date '0001-01-01' and date '9999-12-31'
    or p_through not between date '0001-01-01' and date '9999-12-31' then
  raise exception using errcode='22023',message='Choose a valid export date range.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='Export history is available for vaccination camps.';
 end if;
 if p_from is not null or p_through is not null then
  zone:=coalesce((select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC');
  starts_at:=p_from::timestamp at time zone zone;
  ends_before:=(p_through+1)::timestamp at time zone zone;
 end if;

 -- The first export identifies the person within this camp. The latest supplies their display name.
 with people as materialized (
  select distinct on (e.actor_id) e.actor_id,e.member_id,e.id as source_id,
   first_value(e.id) over (partition by e.actor_id order by e.exported_at,e.id) as option_id,
   coalesce(e.exporter_name,'Staff ID '||e.member_id) as name
  from public.academyos_vaccination_consent_exports e
  where e.workspace_id=p_workspace and e.campus_id=p_campus and e.camp_id=p_camp
  order by e.actor_id,e.exported_at desc,e.id desc
 ), choices as (
  select option_id,source_id,case when count(*) over (partition by lower(name))>1
   then name||' ('||member_id||')' else name end as label from people where not p_csv
 ), candidates as materialized (
  select e.id,e.exporter_name,e.member_id,e.exported_at from public.academyos_vaccination_consent_exports e
  where e.workspace_id=p_workspace and e.campus_id=p_campus and e.camp_id=p_camp
   and (starts_at is null or e.exported_at>=starts_at)
   and (ends_before is null or e.exported_at<ends_before)
   and (p_exporter is null or e.actor_id=(select actor_id from people where option_id=p_exporter))
  order by e.exported_at desc,e.id desc limit (page_size+1) offset p_page*20
 ), visible as (
  select * from candidates order by exported_at desc,id desc limit page_size
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',v.id,'exporter',coalesce(v.exporter_name,'Staff ID '||v.member_id),'exportedAt',v.exported_at,
  'students',(select count(*) from public.academyos_vaccination_consent_audit a where a.export_id=v.id)
 ) order by v.exported_at desc,v.id desc),'[]'::jsonb),
 coalesce(array_agg(v.id order by v.exported_at desc,v.id desc),'{}'::uuid[]),
 case when p_csv then false else (select count(*)>page_size from candidates) end,
 (select coalesce(jsonb_agg(jsonb_build_object('id',option_id,'label',label) order by lower(label),option_id),'[]'::jsonb) from choices),
 (select coalesce(array_agg(source_id order by lower(label),option_id),'{}'::uuid[]) from choices)
 into records,disclosed,has_more,exporters,option_sources from visible v;

 insert into public.academyos_vaccination_export_history_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,page,action,export_ids,
  filter_from,filter_through,filter_exporter,exporter_option_sources
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,p_page,
  case when p_csv then 'csv_export' else 'view' end,disclosed,p_from,p_through,p_exporter,option_sources);
 if not found then raise exception 'Could not log export history access'; end if;
 if p_csv then return records; end if;
 return jsonb_build_object('records',records,'hasMore',has_more,'exporters',exporters);
end;
$$;
revoke all on function public.academyos_medical_camp_export_history(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_export_history(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid,boolean)
 to service_role;

notify pgrst,'reload schema';
commit;
