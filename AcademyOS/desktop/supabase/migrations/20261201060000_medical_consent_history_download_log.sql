begin;

alter table public.academyos_vaccination_export_history_reads
 add column downloader_name text,
 add column filter_exporter_label text;

-- Earlier downloads recorded the selected exporter's camp-specific key but not its display label.
update public.academyos_vaccination_export_history_reads d
set filter_exporter_label=coalesce(e.exporter_name||' ('||e.member_id||')','Staff ID '||e.member_id)
from public.academyos_vaccination_consent_exports e
where d.action='csv_export' and d.filter_exporter=e.id
 and (e.workspace_id,e.campus_id,e.camp_id)=(d.workspace_id,d.campus_id,d.camp_id);

create index academyos_history_csv_downloads_by_camp
 on public.academyos_vaccination_export_history_reads(workspace_id,campus_id,camp_id,read_at desc,id desc)
 where action='csv_export';

create or replace function public.academyos_medical_camp_export_history(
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
 selected_label text;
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
   then name||' ('||member_id||')' else name end as label from people where not p_csv or p_exporter is not null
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
 (select coalesce(jsonb_agg(jsonb_build_object('id',option_id,'label',label) order by lower(label),option_id),'[]'::jsonb) from choices where not p_csv),
 (select coalesce(array_agg(source_id order by lower(label),option_id),'{}'::uuid[]) from choices where not p_csv),
 (select label from choices where p_csv and option_id=p_exporter)
 into records,disclosed,has_more,exporters,option_sources,selected_label from visible v;

 insert into public.academyos_vaccination_export_history_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,page,action,export_ids,
  filter_from,filter_through,filter_exporter,exporter_option_sources,downloader_name,filter_exporter_label
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,p_page,
  case when p_csv then 'csv_export' else 'view' end,disclosed,p_from,p_through,p_exporter,option_sources,
  case when p_csv then (select nullif(btrim(m->>'name'),'') from jsonb_array_elements(school->'members') m
   where m->>'id'=p_member limit 1) end,selected_label);
 if not found then raise exception 'Could not log export history access'; end if;
 if p_csv then return records; end if;
 return jsonb_build_object('records',records,'hasMore',has_more,'exporters',exporters);
end;
$$;

create table public.academyos_vaccination_download_log_reads (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null,
 campus_id text not null,
 camp_id uuid not null,
 actor_id uuid not null,
 member_id text not null,
 page integer not null,
 download_ids uuid[] not null,
 read_at timestamptz not null default clock_timestamp()
);
alter table public.academyos_vaccination_download_log_reads enable row level security;
revoke all on public.academyos_vaccination_download_log_reads from public,anon,authenticated,service_role;

create function public.academyos_medical_camp_download_log(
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
  raise exception using errcode='22023',message='Choose a valid download log page.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='The CSV download log is available for vaccination camps.';
 end if;

 with candidates as materialized (
  select d.id,d.member_id,d.downloader_name,d.read_at,d.filter_from,d.filter_through,
   case when d.filter_exporter is not null then coalesce(d.filter_exporter_label,'Unavailable exporter') end as exporter,
   cardinality(d.export_ids) as export_count
  from public.academyos_vaccination_export_history_reads d
  where d.workspace_id=p_workspace and d.campus_id=p_campus and d.camp_id=p_camp and d.action='csv_export'
  order by d.read_at desc,d.id desc limit 21 offset p_page*20
 ), visible as (
  select * from candidates order by read_at desc,id desc limit 20
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'downloadedBy',coalesce(v.downloader_name||' ('||v.member_id||')','Staff ID '||v.member_id),
   'downloadedAt',v.read_at,'from',v.filter_from,'through',v.filter_through,'exporter',v.exporter,'exports',v.export_count
  ) order by v.read_at desc,v.id desc),'[]'::jsonb),
  coalesce(array_agg(v.id order by v.read_at desc,v.id desc),'{}'::uuid[]),
  (select count(*)>20 from candidates)
 into records,disclosed,has_more from visible v;

 insert into public.academyos_vaccination_download_log_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,page,download_ids
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,p_page,disclosed);
 if not found then raise exception 'Could not audit download log access'; end if;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

revoke all on function public.academyos_medical_camp_download_log(uuid,integer,uuid,text,text,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_download_log(uuid,integer,uuid,text,text,uuid,integer)
 to service_role;

notify pgrst,'reload schema';
commit;
