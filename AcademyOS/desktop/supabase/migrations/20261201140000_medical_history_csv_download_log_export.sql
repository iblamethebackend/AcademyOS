begin;

alter table public.academyos_vaccination_log_export_csv_download_reads
 alter column page drop not null,
 add column action text not null default 'view',
 add constraint academyos_history_csv_download_read_action check (
  (action='view' and page is not null) or (action='csv_export' and page is null)
 );

-- The trailing default preserves the previous release's paged reads.
drop function public.academyos_medical_camp_log_export_csv_downloads(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid);
create function public.academyos_medical_camp_log_export_csv_downloads(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_camp uuid,p_page integer,
 p_from date default null,p_through date default null,p_downloader uuid default null,p_csv boolean default false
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
 downloaders jsonb;
 option_sources jsonb;
 -- NULL limits include every matching download in the CSV.
 page_size integer:=case when p_csv then null else 20 end;
begin
 if p_csv is null or (p_csv and p_page is not null)
    or (not p_csv and (p_page is null or p_page not between 0 and 10000)) then
  raise exception using errcode='22023',message='Choose a valid history CSV downloads page.';
 end if;
 if p_from>p_through or p_from not between date '0001-01-01' and date '9999-12-31'
    or p_through not between date '0001-01-01' and date '9999-12-31' then
  raise exception using errcode='22023',message='Choose a valid download date range.';
 end if;
 school:=public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 camp:=public.academyos_medical_camp_for_attendance(school,p_workspace,p_member,p_campus,p_camp);
 if camp.kind<>'vaccination' then
  raise exception using errcode='40001',message='History CSV downloads are available for vaccination camps.';
 end if;

 if p_from is not null or p_through is not null then
  zone:=coalesce((select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC');
  starts_at:=p_from::timestamp at time zone zone;
  ends_before:=(p_through+1)::timestamp at time zone zone;
 end if;

 with camp_downloads as not materialized (
  select d.*,coalesce(d.downloader_name||' ('||d.member_id||')','Staff ID '||d.member_id) as display_name
  from public.academyos_vaccination_download_log_export_reads d
  where d.workspace_id=p_workspace and d.campus_id=p_campus and d.camp_id=p_camp and d.action='csv_export'
 ), people as materialized (
  -- The first camp download supplies a stable filter key and the latest supplies the label.
  select distinct on (actor_id) actor_id,id as label_source,display_name,
   first_value(id) over (partition by actor_id order by read_at,id) as option_id
  from camp_downloads
  where not p_csv or p_downloader is not null
  order by actor_id,read_at desc,id desc
 ), candidates as materialized (
  select d.id,d.workspace_id,d.campus_id,d.camp_id,d.display_name,d.read_at,
   d.filter_from,d.filter_through,d.filter_exporter,d.filter_exporter_label,cardinality(d.export_ids) as row_count
  from camp_downloads d
  where (starts_at is null or d.read_at>=starts_at) and (ends_before is null or d.read_at<ends_before)
    and (p_downloader is null or d.actor_id=(select actor_id from people where option_id=p_downloader))
  order by d.read_at desc,d.id desc limit (page_size+1) offset p_page*20
 ), visible as (
  select * from candidates order by read_at desc,id desc limit page_size
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'downloadedBy',v.display_name,
   'downloadedAt',v.read_at,'from',v.filter_from,'through',v.filter_through,
   'exporter',case when v.filter_exporter is not null then
     coalesce(v.filter_exporter_label,e.exporter_name||' ('||e.member_id||')','Staff ID '||e.member_id,'Unavailable exporter')
   end,'rows',v.row_count
  ) order by v.read_at desc,v.id desc),'[]'::jsonb),
  coalesce(array_agg(v.id order by v.read_at desc,v.id desc),'{}'::uuid[]),
  case when p_csv then false else (select count(*)>20 from candidates) end,
  (select coalesce(jsonb_agg(jsonb_build_object('id',option_id,'label',display_name)
    order by lower(display_name),option_id),'[]'::jsonb) from people where not p_csv),
  (select coalesce(jsonb_object_agg(option_id::text,label_source),'{}'::jsonb) from people where not p_csv)
 into records,disclosed,has_more,downloaders,option_sources
 from visible v
 -- Older downloads stored the selected exporter's first camp export as the filter key.
 left join public.academyos_vaccination_download_log_reads e
  on v.filter_exporter_label is null and e.id=v.filter_exporter and e.action='csv_export'
  and (e.workspace_id,e.campus_id,e.camp_id)=(v.workspace_id,v.campus_id,v.camp_id) and e.read_at<=v.read_at;

 insert into public.academyos_vaccination_log_export_csv_download_reads(
  workspace_id,campus_id,camp_id,actor_id,member_id,action,page,download_ids,filter_from,filter_through,filter_downloader,downloader_options
 ) values(p_workspace,p_campus,p_camp,p_actor,p_member,case when p_csv then 'csv_export' else 'view' end,p_page,disclosed,p_from,p_through,p_downloader,option_sources);
 if not found then raise exception 'Could not audit history CSV download access'; end if;
 if p_csv then return records; end if;
 return jsonb_build_object('records',records,'hasMore',has_more,'downloaders',downloaders);
end;
$$;

revoke all on function public.academyos_medical_camp_log_export_csv_downloads(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_medical_camp_log_export_csv_downloads(uuid,integer,uuid,text,text,uuid,integer,date,date,uuid,boolean)
 to service_role;

notify pgrst,'reload schema';
commit;
