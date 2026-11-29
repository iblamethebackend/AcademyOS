begin;

alter table public.academyos_vaccination_download_log_export_reads
 add column downloader_name text,
 add column filter_exporter_label text;

create index academyos_log_export_history_csv_downloads_by_camp
 on public.academyos_vaccination_download_log_export_reads(workspace_id,campus_id,camp_id,read_at desc,id desc)
 where action='csv_export';

-- Capture display labels while the file is created so subsequent name changes do not change its history.
create or replace function public.academyos_medical_camp_download_log_exports(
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
 option_sources jsonb;
 selected_exporter_label text;
 -- NULL limits include every matching record in the CSV.
 page_size integer:=case when p_csv then null else 20 end;
begin
 if p_csv is null or (p_csv and p_page is not null)
    or (not p_csv and (p_page is null or p_page not between 0 and 10000)) then
  raise exception using errcode='22023',message='Choose a valid download log export page.';
 end if;
 if p_from>p_through or p_from not between date '0001-01-01' and date '9999-12-31'
    or p_through not between date '0001-01-01' and date '9999-12-31' then
  raise exception using errcode='22023',message='Choose a valid export date range.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='Download log exports are available for vaccination camps.';
 end if;

 if p_from is not null or p_through is not null then
  zone:=coalesce((select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC');
  starts_at:=p_from::timestamp at time zone zone;
  ends_before:=(p_through+1)::timestamp at time zone zone;
 end if;

 with camp_exports as not materialized (
  select e.*,coalesce(e.exporter_name||' ('||e.member_id||')','Staff ID '||e.member_id) as display_name
  from public.academyos_vaccination_download_log_reads e
  where e.workspace_id=p_workspace and e.campus_id=p_campus and e.camp_id=p_camp and e.action='csv_export'
 ), people as materialized (
  -- A person's first camp export supplies the filter key and their latest supplies its label.
  select distinct on (actor_id) actor_id,id as label_source,display_name,
   first_value(id) over (partition by actor_id order by read_at,id) as option_id
  from camp_exports
  where not p_csv or p_exporter is not null
  order by actor_id,read_at desc,id desc
 ), candidates as materialized (
  select e.id,e.workspace_id,e.campus_id,e.camp_id,e.display_name,e.read_at,
   e.filter_from,e.filter_through,e.filter_downloader,e.filter_downloader_label,cardinality(e.download_ids) as entry_count
  from camp_exports e
  where (starts_at is null or e.read_at>=starts_at) and (ends_before is null or e.read_at<ends_before)
    and (p_exporter is null or e.actor_id=(select actor_id from people where option_id=p_exporter))
  order by e.read_at desc,e.id desc limit (page_size+1) offset p_page*20
 ), visible as (
  select * from candidates order by read_at desc,id desc limit page_size
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'exportedBy',v.display_name,
   'exportedAt',v.read_at,'from',v.filter_from,'through',v.filter_through,
   'downloader',case when v.filter_downloader is not null then
     coalesce(v.filter_downloader_label,d.downloader_name||' ('||d.member_id||')','Staff ID '||d.member_id,'Unavailable downloader')
   end,'entries',v.entry_count
  ) order by v.read_at desc,v.id desc),'[]'::jsonb),
  coalesce(array_agg(v.id order by v.read_at desc,v.id desc),'{}'::uuid[]),
  case when p_csv then false else (select count(*)>20 from candidates) end,
  (select coalesce(jsonb_agg(jsonb_build_object('id',option_id,'label',display_name)
    order by lower(display_name),option_id),'[]'::jsonb) from people where not p_csv),
  (select coalesce(jsonb_object_agg(option_id::text,label_source),'{}'::jsonb) from people where not p_csv),
  (select display_name from people where p_csv and option_id=p_exporter)
 into records,disclosed,has_more,exporters,option_sources,selected_exporter_label
 from visible v
 -- Older exports only stored the selected downloader's first download as the key.
 left join public.academyos_vaccination_export_history_reads d
  on v.filter_downloader_label is null and d.id=v.filter_downloader and d.action='csv_export'
  and (d.workspace_id,d.campus_id,d.camp_id)=(v.workspace_id,v.campus_id,v.camp_id) and d.read_at<=v.read_at;

 insert into public.academyos_vaccination_download_log_export_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,action,page,export_ids,filter_from,filter_through,
  filter_exporter,exporter_options,downloader_name,filter_exporter_label
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,case when p_csv then 'csv_export' else 'view' end,
  p_page,disclosed,p_from,p_through,p_exporter,option_sources,
  case when p_csv then (select nullif(btrim(m->>'name'),'') from jsonb_array_elements(school->'members') m
    where m->>'id'=p_member limit 1) end,selected_exporter_label);
 if not found then raise exception 'Could not audit download log export history access'; end if;
 if p_csv then return records; end if;
 return jsonb_build_object('records',records,'hasMore',has_more,'exporters',exporters);
end;
$$;

create table public.academyos_vaccination_log_export_csv_download_reads (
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
alter table public.academyos_vaccination_log_export_csv_download_reads enable row level security;
revoke all on public.academyos_vaccination_log_export_csv_download_reads from public,anon,authenticated,service_role;

create function public.academyos_medical_camp_log_export_csv_downloads(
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
  raise exception using errcode='22023',message='Choose a valid history CSV downloads page.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='History CSV downloads are available for vaccination camps.';
 end if;

 with candidates as materialized (
  select d.id,d.workspace_id,d.campus_id,d.camp_id,d.member_id,d.downloader_name,d.read_at,
   d.filter_from,d.filter_through,d.filter_exporter,d.filter_exporter_label,cardinality(d.export_ids) as row_count
  from public.academyos_vaccination_download_log_export_reads d
  where d.workspace_id=p_workspace and d.campus_id=p_campus and d.camp_id=p_camp and d.action='csv_export'
  order by d.read_at desc,d.id desc limit 21 offset p_page*20
 ), visible as (
  select * from candidates order by read_at desc,id desc limit 20
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'downloadedBy',coalesce(v.downloader_name||' ('||v.member_id||')','Staff ID '||v.member_id),
   'downloadedAt',v.read_at,'from',v.filter_from,'through',v.filter_through,
   'exporter',case when v.filter_exporter is not null then
     coalesce(v.filter_exporter_label,e.exporter_name||' ('||e.member_id||')','Staff ID '||e.member_id,'Unavailable exporter')
   end,'rows',v.row_count
  ) order by v.read_at desc,v.id desc),'[]'::jsonb),
  coalesce(array_agg(v.id order by v.read_at desc,v.id desc),'{}'::uuid[]),
  (select count(*)>20 from candidates)
 into records,disclosed,has_more
 from visible v
 -- Older downloads stored the selected exporter's first camp export as the filter key.
 left join public.academyos_vaccination_download_log_reads e
  on v.filter_exporter_label is null and e.id=v.filter_exporter and e.action='csv_export'
  and (e.workspace_id,e.campus_id,e.camp_id)=(v.workspace_id,v.campus_id,v.camp_id) and e.read_at<=v.read_at;

 insert into public.academyos_vaccination_log_export_csv_download_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,page,download_ids
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,p_page,disclosed);
 if not found then raise exception 'Could not audit history CSV download access'; end if;
 return jsonb_build_object('records',records,'hasMore',has_more);
end;
$$;

revoke all on function public.academyos_medical_camp_log_export_csv_downloads(uuid,integer,uuid,text,text,uuid,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_log_export_csv_downloads(uuid,integer,uuid,text,text,uuid,integer)
 to service_role;

notify pgrst,'reload schema';
commit;
