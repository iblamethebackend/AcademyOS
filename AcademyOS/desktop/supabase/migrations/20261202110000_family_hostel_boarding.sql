begin;

create index academyos_hostel_roll_call_child_latest
 on public.academyos_hostel_roll_call(workspace_id,campus_id,student_id,night_date desc);

create index academyos_hostel_leave_child
 on public.academyos_hostel_leave(workspace_id,campus_id,student_id);

create function public.academyos_family_hostel_boarding(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_timezone text
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with access as materialized (
  select l.workspace_id,l.student_id,
   public.academyos_certificate_campus(w.configuration,l.student_id) as campus,
   statement_timestamp() as checked_at
  from public.academyos_family_links l
  join public.academyos_workspaces w on w.id=l.workspace_id and w.revision=p_revision
  where l.id=p_link and l.user_id=p_user and l.email=p_email and l.role='guardian'
   and l.accepted_at is not null and l.revoked_at is null and p_timezone is not null
   and w.configuration->'brand'->'parentPortal'='true'::jsonb
   and exists(select 1 from jsonb_array_elements(w.configuration->'students') s where s->>'id'=l.student_id)
 ), active as (
  select a.id,a.workspace_id,a.student_id,a.campus_id,r.name as room_name,b.label as bed_label
  from access x
  join public.academyos_hostel_assignments a
   on a.workspace_id=x.workspace_id and a.student_id=x.student_id and a.campus_id=x.campus->>'id' and a.released_at is null
  join public.academyos_hostel_rooms r on r.workspace_id=a.workspace_id and r.campus_id=a.campus_id and r.id=a.room_id
  join public.academyos_hostel_beds b
   on b.workspace_id=a.workspace_id and b.campus_id=a.campus_id and b.room_id=r.id and b.id=a.bed_id
 )
 select jsonb_build_object(
  'assignment',case when a.id is not null then jsonb_build_object(
   'campusName',x.campus->>'name','roomName',a.room_name,'bedLabel',a.bed_label) end,
  'leave',case when l.id is not null then jsonb_build_object(
   'status',case when l.returned_at is not null then 'returned'
    when l.departed_at is not null and l.expected_return_at<=x.checked_at then 'overdue'
    when l.departed_at is not null then 'on_leave'
    when l.status in ('approved','pending') and l.expected_return_at<=x.checked_at then 'expired'
    else l.status end,
   'startsAt',l.starts_at,'expectedReturnAt',l.expected_return_at,'returnedAt',l.returned_at) end,
  'rollCall',case
   when l.status='approved' and l.departed_at is not null and l.returned_at is null then jsonb_build_object(
    'date',public.academyos_hostel_roll_call_night(x.checked_at,p_timezone),'status','on_leave')
   when m.night_date is not null then jsonb_build_object(
    'date',m.night_date,
    'status',case when exists(
     select 1 from public.academyos_hostel_leave r
     where r.workspace_id=a.workspace_id and r.campus_id=a.campus_id and r.student_id=a.student_id
      and r.status='approved' and r.returned_at>m.marked_at and r.returned_at<=x.checked_at
      and r.returned_at<((m.night_date+1+time '06:00') at time zone p_timezone)
    ) then 'awaiting_recheck' else m.status end)
   end
 )
 from access x
 left join active a on true
 left join lateral (
  select v.id,v.status,v.starts_at,v.expected_return_at,v.departed_at,v.returned_at
  from public.academyos_hostel_leave v
  where v.workspace_id=a.workspace_id and v.campus_id=a.campus_id and v.student_id=a.student_id
  order by (v.departed_at is not null and v.returned_at is null) desc,
   (v.departed_at is null and v.status in ('approved','pending') and v.expected_return_at>x.checked_at) desc,
   case when v.departed_at is null and v.status in ('pending','approved') and v.expected_return_at>x.checked_at
    then v.starts_at end,
   coalesce(v.returned_at,v.decided_at,v.requested_at) desc,v.id
  limit 1
 ) l on true
 left join lateral (
  select m.night_date,m.status,m.marked_at
  from public.academyos_hostel_roll_call m
  where m.workspace_id=a.workspace_id and m.campus_id=a.campus_id and m.student_id=a.student_id
   and m.night_date<=public.academyos_hostel_roll_call_night(x.checked_at,p_timezone)
  order by m.night_date desc limit 1
 ) m on true;
$$;

revoke all on function public.academyos_family_hostel_boarding(uuid,uuid,text,integer,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_family_hostel_boarding(uuid,uuid,text,integer,text) to service_role;

notify pgrst,'reload schema';
commit;
