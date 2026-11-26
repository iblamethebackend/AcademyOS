begin;

create table public.academyos_lab_practicals (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 title text not null check (length(btrim(title)) between 1 and 120),
 syllabus text not null default '' check (length(syllabus)<=100),
 grade text not null default '' check (length(grade)<=40),
 equipment jsonb not null check (jsonb_typeof(equipment)='array' and jsonb_array_length(equipment)<=20),
 active boolean not null default true,
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 foreign key(workspace_id,room_id) references public.academyos_lab_rooms(workspace_id,id) on delete cascade
);
create index academyos_lab_practicals_room on public.academyos_lab_practicals(workspace_id,room_id,lower(title),id);
alter table public.academyos_lab_practicals enable row level security;
revoke all on public.academyos_lab_practicals from public,anon,authenticated;
grant select,insert,update(title,syllabus,grade,equipment,active,revision,updated_by,updated_at) on public.academyos_lab_practicals to service_role;

alter table public.academyos_lab_bookings
 add column practical_snapshot jsonb check (jsonb_typeof(practical_snapshot)='object');
grant update(practical_snapshot) on public.academyos_lab_bookings to service_role;

create function public.academyos_read_labs_with_practicals(
 p_workspace uuid,p_campuses text[],p_view text,p_date date,p_page integer,p_requester uuid,p_room uuid,p_query text,p_grade text
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 result jsonb;
 records jsonb;
 more boolean;
begin
 result:=public.academyos_read_labs(p_workspace,p_campuses,p_view,p_date,p_page,p_requester,p_room,p_query);
 if p_view='practicals' then
  with visible as (
   select t.* from public.academyos_lab_practicals t
   join public.academyos_lab_rooms r on r.workspace_id=t.workspace_id and r.id=t.room_id
   where t.workspace_id=p_workspace and r.campus_id=any(p_campuses)
    and (p_room is null or p_room=t.room_id)
    and (p_requester is null or (p_room is not null and t.active and (t.grade='' or t.grade=p_grade)))
    and (p_query='' or strpos(lower(t.title),lower(p_query))>0 or strpos(lower(t.syllabus),lower(p_query))>0)
   order by lower(t.title),t.id limit 21 offset p_page::bigint*20
  ), page as (
   select *,row_number() over(order by lower(title),id) as position from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'roomId',p.room_id,'title',p.title,
   'syllabus',p.syllabus,'grade',p.grade,'active',p.active,'revision',p.revision,'equipment',(
    select coalesce(jsonb_agg(req.value || jsonb_build_object('name',e.name,'code',e.code) order by req.ordinality),'[]')
    from jsonb_array_elements(p.equipment) with ordinality req
    join public.academyos_lab_equipment e on e.workspace_id=p_workspace and e.room_id=p.room_id and e.id=(req.value->>'id')::uuid
   )) order by p.position) filter(where p.position<=20),'[]'),count(*)>20 into records,more
   from page p;
  return result || jsonb_build_object('practicals',records,'hasMore',more);
 elsif p_view='practical_equipment' and p_requester is null then
  with visible as (
   select e.* from public.academyos_lab_equipment e
   join public.academyos_lab_rooms r on r.workspace_id=e.workspace_id and r.id=e.room_id
   where e.workspace_id=p_workspace and e.room_id=p_room and r.campus_id=any(p_campuses)
    and (p_query='' or strpos(lower(e.name),lower(p_query))>0 or strpos(lower(e.code),lower(p_query))>0)
   order by lower(e.name),e.id limit 21 offset p_page::bigint*20
  ), page as (
   select *,row_number() over(order by lower(name),id) as position from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'roomId',room_id,'name',name,'code',code,
   'quantity',quantity,'available',available,'minimum',minimum) order by position)
   filter(where position<=20),'[]'),count(*)>20 into records,more from page;
  return result || jsonb_build_object('equipment',records,'hasMore',more);
 elsif p_view='bookings' then
  select coalesce(jsonb_agg(entry.value || case when b.practical_snapshot is null then '{}'::jsonb
   else jsonb_build_object('practical',b.practical_snapshot || jsonb_build_object('equipment',(
    select coalesce(jsonb_agg(req.value || case when p_requester is null then jsonb_build_object(
      'available',coalesce(e.available,0),'issued',(
      select coalesce(sum(i.quantity),0) from public.academyos_lab_issues i
      where i.workspace_id=p_workspace and i.room_id=b.room_id and i.booking_id=b.id
       and i.equipment_id=e.id and i.returned_on is null
     )) else '{}'::jsonb end order by req.ordinality),'[]')
    from jsonb_array_elements(b.practical_snapshot->'equipment') with ordinality req
    left join public.academyos_lab_equipment e on e.workspace_id=p_workspace and e.room_id=b.room_id and e.id=(req.value->>'id')::uuid
   ))) end order by entry.ordinality),'[]') into records
  from jsonb_array_elements(result->'bookings') with ordinality entry
  join public.academyos_lab_bookings b on b.workspace_id=p_workspace and b.id=(entry.value->>'id')::uuid;
  return result || jsonb_build_object('bookings',records);
 end if;
 return result;
end;
$$;

create function public.academyos_write_labs_with_practicals(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 room_id_value uuid:=(p_values->>'roomId')::uuid;
 practical_id uuid:=(p_values->>'practicalId')::uuid;
 expected_revision integer:=(p_values->>'practicalRevision')::integer;
 practical public.academyos_lab_practicals;
 booking public.academyos_lab_bookings;
 snapshot jsonb;
 kit jsonb;
 requested_count integer;
 title_value text:=p_values->>'title';
 syllabus_value text:=coalesce(p_values->>'syllabus','');
 grade_value text:=coalesce(p_values->>'grade','');
 active_value boolean:=coalesce((p_values->>'active')::boolean,true);
begin
 if p_action='save_practical' then
  select configuration into school from public.academyos_workspaces
   where id=p_workspace and revision=p_revision for share;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload Science labs.'; end if;
  if not exists(
   select 1 from public.academyos_lab_rooms r join lateral jsonb_array_elements(school->'campuses') c on c->>'id'=r.campus_id
   where r.workspace_id=p_workspace and r.id=room_id_value and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
  ) then raise exception using errcode='22023',message='Choose a lab at a campus assigned to you.'; end if;

  if grade_value<>'' and not exists(
   select 1 from jsonb_array_elements(school->'academic'->'grades') g where g #>> '{}' = grade_value
  ) then raise exception using errcode='22023',message='Choose a grade from the school’s academic setup.'; end if;

  kit:=p_values->'equipment';
  if kit is null or jsonb_typeof(kit)<>'array' or jsonb_array_length(kit)>20 then
   raise exception using errcode='22023',message='Choose up to 20 equipment items.';
  end if;
  requested_count:=jsonb_array_length(kit);
  if requested_count<>(
   select count(distinct e.id) from jsonb_array_elements(kit) req
   join public.academyos_lab_equipment e on e.workspace_id=p_workspace and e.room_id=room_id_value and e.id=(req->>'id')::uuid
   where (req->>'quantity')::integer between 1 and 100000
  ) then raise exception using errcode='22023',message='Choose unique equipment items from this lab and enter valid quantities.'; end if;

  if expected_revision=0 then
   insert into public.academyos_lab_practicals(id,workspace_id,room_id,title,syllabus,grade,equipment,active,created_by,updated_by)
    values(p_id,p_workspace,room_id_value,title_value,syllabus_value,grade_value,kit,active_value,p_actor,p_actor)
    on conflict(id) do nothing;
   if found then return; end if;
  end if;
  select * into practical from public.academyos_lab_practicals t
   where t.id=p_id and t.workspace_id=p_workspace and t.room_id=room_id_value for update;
  if practical.updated_by=p_actor and practical.revision in (expected_revision,expected_revision+1)
   and practical.title=title_value and practical.syllabus=syllabus_value and practical.grade=grade_value and practical.equipment=kit and practical.active=active_value
   then return; end if;
  if practical.id is null or practical.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This practical changed. Reopen it before saving.';
  end if;
  update public.academyos_lab_practicals set title=title_value,syllabus=syllabus_value,grade=grade_value,equipment=kit,
   active=active_value,revision=revision+1,updated_by=p_actor,updated_at=now()
   where id=p_id and workspace_id=p_workspace;
  return;
 end if;

 if p_action<>'request_booking' then
  perform public.academyos_write_labs(p_workspace,p_revision,p_actor,p_member,p_action,p_id,p_today,p_values);
  return;
 end if;

 perform pg_advisory_xact_lock(hashtextextended('academyos:lab-request:'||p_id::text,0));
 select * into booking from public.academyos_lab_bookings b where b.workspace_id=p_workspace and b.id=p_id;
 if booking.id is not null then
  if (booking.practical_snapshot->>'id')::uuid is distinct from practical_id
    or (booking.practical_snapshot->>'revision')::integer is distinct from expected_revision then
   raise exception using errcode='40001',message='This request conflicts with a saved booking. Reopen the form.';
  end if;
  if practical_id is not null then
   p_values:=p_values || jsonb_build_object('title',booking.title);
  end if;
 elsif practical_id is not null then
  select configuration into school from public.academyos_workspaces
   where id=p_workspace and revision=p_revision for share;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload Science labs.'; end if;
  select * into practical from public.academyos_lab_practicals t
   where t.workspace_id=p_workspace and t.id=practical_id and t.room_id=room_id_value for share;
  if practical.id is null or not practical.active or practical.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This practical has changed or is unavailable. Reopen the booking form.';
  end if;

  if practical.grade<>'' and not exists(
   select 1 from jsonb_array_elements(school->'classes') c where c->>'id'=p_values->>'classId' and c->>'grade'=practical.grade
  ) then raise exception using errcode='22023',message='Choose a practical for this class’s grade.'; end if;

  select coalesce(jsonb_agg(req.value || jsonb_build_object('name',e.name,'code',e.code) order by req.ordinality),'[]')
   into kit from jsonb_array_elements(practical.equipment) with ordinality req
   join public.academyos_lab_equipment e on e.workspace_id=p_workspace and e.room_id=room_id_value and e.id=(req.value->>'id')::uuid;
  if jsonb_array_length(kit)<>jsonb_array_length(practical.equipment) then
   raise exception using errcode='40001',message='Equipment for this practical has changed. Ask lab staff to update the practical.';
  end if;
  snapshot:=jsonb_build_object('id',practical.id,'syllabus',practical.syllabus,'revision',practical.revision,'equipment',kit);
  p_values:=p_values || jsonb_build_object('title',practical.title);
 end if;

 perform public.academyos_write_labs(p_workspace,p_revision,p_actor,p_member,p_action,p_id,p_today,p_values);
 if snapshot is not null then
  update public.academyos_lab_bookings set practical_snapshot=snapshot where workspace_id=p_workspace and id=p_id;
 end if;
end;
$$;

revoke all on function public.academyos_read_labs_with_practicals(uuid,text[],text,date,integer,uuid,uuid,text,text),
 public.academyos_write_labs_with_practicals(uuid,integer,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_labs_with_practicals(uuid,text[],text,date,integer,uuid,uuid,text,text),
 public.academyos_write_labs_with_practicals(uuid,integer,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
