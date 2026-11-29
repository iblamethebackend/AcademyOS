begin;

alter table public.academyos_lab_rooms add column kind text not null default 'science'
 check (kind in ('science','computer'));

-- Keep existing science-lab reads scoped to science rooms. Both room types use
-- the same booking table and the same workspace/day lock for conflict checks.

create or replace function public.academyos_read_labs(
 p_workspace uuid,p_campuses text[],p_view text,p_date date,p_page integer,p_requester uuid,p_room uuid,p_query text
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with rooms as materialized (
  select id,name,campus_id from public.academyos_lab_rooms
   where workspace_id=p_workspace and kind='science' and campus_id=any(p_campuses)
 ),
 bookings as (
  select jsonb_build_object('id',b.id,'roomId',b.room_id,'roomName',r.name,'className',b.class_name,'teacherName',b.teacher_name,
    'title',b.title,'date',b.school_date,'startsAt',to_char(b.starts_at,'HH24:MI'),'endsAt',to_char(b.ends_at,'HH24:MI'),
    'status',b.status,'declineReason',b.decline_reason,'canCancel',b.status in ('pending','approved') and not exists(
      select 1 from public.academyos_lab_issues i where i.workspace_id=b.workspace_id and i.room_id=b.room_id and i.booking_id=b.id
    )) as value,
    row_number() over(order by b.starts_at,b.id) as position
   from public.academyos_lab_bookings b
   join public.academyos_lab_rooms r on r.workspace_id=b.workspace_id and r.id=b.room_id
   where p_view='bookings' and r.kind='science' and b.workspace_id=p_workspace and b.school_date=p_date and
    (case when p_requester is null then b.room_id in (select id from rooms) else b.requested_by=p_requester end)
   order by b.starts_at,b.id offset p_page::bigint*20 limit 21
 ),
 equipment as (
  select jsonb_build_object('id',e.id,'roomId',e.room_id,'name',e.name,'code',e.code,'quantity',e.quantity,
    'available',e.available,'minimum',e.minimum) as value,
    row_number() over(order by lower(e.name),e.id) as position
   from public.academyos_lab_equipment e join rooms r on r.id=e.room_id
   where p_requester is null and p_view='equipment' and e.workspace_id=p_workspace and
    (p_room is null or (e.room_id=p_room and e.available>0)) and
    (p_query='' or strpos(lower(e.name),lower(p_query))>0 or strpos(lower(e.code),lower(p_query))>0)
   order by lower(e.name),e.id offset p_page::bigint*20 limit 21
 ),
 issues as (
  select jsonb_build_object('id',i.id,'roomId',i.room_id,'className',b.class_name,'bookingTitle',b.title,'equipmentName',e.name,
    'quantity',i.quantity,'damaged',i.damaged,'damageNote',i.damage_note,'issuedOn',i.issued_on,'returnedOn',i.returned_on) as value,
    row_number() over(order by (i.returned_on is not null),i.issued_at desc,i.id) as position
   from public.academyos_lab_issues i join rooms r on r.id=i.room_id
   join public.academyos_lab_bookings b on b.workspace_id=i.workspace_id and b.room_id=i.room_id and b.id=i.booking_id
   join public.academyos_lab_equipment e on e.workspace_id=i.workspace_id and e.room_id=i.room_id and e.id=i.equipment_id
   where p_requester is null and p_view='issues' and i.workspace_id=p_workspace
   order by (i.returned_on is not null),i.issued_at desc,i.id offset p_page::bigint*20 limit 21
 )
 select jsonb_build_object(
  'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'campusId',campus_id) order by name,id) from rooms),'[]'),
  'bookings',coalesce((select jsonb_agg(value order by position) from bookings where position<=p_page::bigint*20+20),'[]'),
  'equipment',coalesce((select jsonb_agg(value order by position) from equipment where position<=p_page::bigint*20+20),'[]'),
  'issues',coalesce((select jsonb_agg(value order by position) from issues where position<=p_page::bigint*20+20),'[]'),
  'hasMore',exists(select 1 from bookings where position>p_page::bigint*20+20) or
    exists(select 1 from equipment where position>p_page::bigint*20+20) or
    exists(select 1 from issues where position>p_page::bigint*20+20)
 );
$$;

create or replace function public.academyos_write_labs(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 campus jsonb;
 school_class jsonb;
 teacher jsonb;
 staff_campuses text[];
 lab_kind text:=coalesce(p_values->>'labKind','science');
 room public.academyos_lab_rooms;
 booking public.academyos_lab_bookings;
 equipment public.academyos_lab_equipment;
 issue public.academyos_lab_issues;
 chosen_room uuid:=(p_values->>'roomId')::uuid;
 chosen_booking uuid:=(p_values->>'bookingId')::uuid;
 chosen_equipment uuid:=(p_values->>'equipmentId')::uuid;
 target_class_id text:=p_values->>'classId';
 booking_date date:=(p_values->>'date')::date;
 starts time:=(p_values->>'startsAt')::time;
 ends time:=(p_values->>'endsAt')::time;
 amount integer:=(p_values->>'quantity')::integer;
 minimum integer:=(p_values->>'minimum')::integer;
 damage integer:=(p_values->>'damaged')::integer;
 provided_damage_note text:=p_values->>'damageNote';
 decision text;
begin
 if lab_kind not in ('science','computer') or
    (lab_kind='computer' and p_action not in ('add_room','request_booking','approve_booking','decline_booking','cancel_booking')) then
  raise exception using errcode='22023',message='Choose a valid lab action.';
 end if;

 select configuration into school from public.academyos_workspaces
  where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Science labs.'; end if;

 select coalesce(array_agg(entry->>'id'),array[]::text[]) into staff_campuses
  from jsonb_array_elements(school->'campuses') entry
  where entry->>'inChargeId'=p_member or (entry->'staffIds') ? p_member;

 if p_action='add_room' then
  select entry into campus from jsonb_array_elements(school->'campuses') entry where entry->>'id'=p_values->>'campusId';
  if not coalesce((campus->>'id')=any(staff_campuses),false) then
   raise exception using errcode='22023',message='Choose a campus assigned to you.';
  end if;
  insert into public.academyos_lab_rooms(id,workspace_id,campus_id,name,created_by,kind)
   values(p_id,p_workspace,campus->>'id',p_values->>'name',p_actor,lab_kind) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_lab_rooms r where r.id=p_id and r.workspace_id=p_workspace
    and r.kind=lab_kind and r.campus_id=campus->>'id' and r.name=p_values->>'name' and r.created_by=p_actor) then return; end if;
 elsif p_action='add_equipment' then
  select * into room from public.academyos_lab_rooms r where r.id=chosen_room and r.workspace_id=p_workspace and r.kind=lab_kind;
  if not coalesce(room.campus_id=any(staff_campuses),false) then
   raise exception using errcode='22023',message='Choose a lab at a campus assigned to you.';
  end if;
  insert into public.academyos_lab_equipment(id,workspace_id,room_id,name,code,quantity,available,minimum,created_by)
   values(p_id,p_workspace,room.id,p_values->>'name',p_values->>'code',amount,amount,minimum,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_lab_equipment e where e.id=p_id and e.workspace_id=p_workspace
    and e.room_id=room.id and e.name=p_values->>'name' and e.code=p_values->>'code' and e.created_by=p_actor) then return; end if;
 elsif p_action in ('request_booking','approve_booking','decline_booking','cancel_booking','issue') then
  if p_action='request_booking' then
   select * into room from public.academyos_lab_rooms r where r.id=chosen_room and r.workspace_id=p_workspace and r.kind=lab_kind;
  else
   select * into booking from public.academyos_lab_bookings b
    where b.id=coalesce(chosen_booking,p_id) and b.workspace_id=p_workspace for update;
   select * into room from public.academyos_lab_rooms r where r.id=booking.room_id and r.workspace_id=p_workspace and r.kind=lab_kind;
   if room.id is null or (p_action='cancel_booking' and booking.requested_by is distinct from p_actor) or
      (p_action<>'cancel_booking' and not coalesce(room.campus_id=any(staff_campuses),false)) then
    raise exception using errcode='22023',message='Choose an accessible lab booking.';
   end if;
   target_class_id:=booking.class_id;
   booking_date:=booking.school_date;
   starts:=booking.starts_at;
   ends:=booking.ends_at;
  end if;

  if p_action in ('request_booking','approve_booking') then
   select entry into school_class from jsonb_array_elements(school->'classes') entry where entry->>'id'=target_class_id;
   select entry into teacher from jsonb_array_elements(school->'members') entry
    where entry->>'id'=coalesce(booking.teacher_id,p_member) and entry->>'status'='Active';
   if teacher is null or room.id is null or school_class->>'campusId' is distinct from room.campus_id or not (
    coalesce(school_class->>'classTeacherId'=teacher->>'id',false) or exists(
     select 1 from jsonb_array_elements(school_class->'subjectTeachers') entry where entry->>'memberId'=teacher->>'id'
    )
   ) then
    raise exception using errcode='22023',message='The teacher must be assigned to this class and the lab must be on the class campus.';
   end if;
   if booking.status='approved' then return; end if;
   if booking_date<p_today or booking_date>p_today+90 or starts>=ends then
    raise exception using errcode='22023',message='Choose a valid upcoming lab slot.';
   end if;
   perform pg_advisory_xact_lock(hashtextextended('academyos:lab-booking:'||p_workspace::text||':'||booking_date::text,0));
   if p_action='request_booking' and exists(select 1 from public.academyos_lab_bookings b where b.id=p_id and
      b.workspace_id=p_workspace and b.requested_by=p_actor and b.room_id=room.id and b.class_id=target_class_id
      and b.title=p_values->>'title' and b.school_date=booking_date and b.starts_at=starts and b.ends_at=ends) then return; end if;
   if exists(select 1 from public.academyos_lab_bookings b
      where b.workspace_id=p_workspace and b.school_date=booking_date and b.id<>p_id and b.status='approved'
       and b.starts_at<ends and b.ends_at>starts
       and (b.room_id=room.id or b.class_id=target_class_id or b.teacher_id=teacher->>'id')) then
    raise exception using errcode='40001',message='This slot overlaps a confirmed lab booking for the room, class or teacher.';
   end if;
  end if;

  if p_action='request_booking' then
   insert into public.academyos_lab_bookings(id,workspace_id,room_id,class_id,teacher_id,class_name,teacher_name,title,
     school_date,starts_at,ends_at,requested_by)
    values(p_id,p_workspace,room.id,target_class_id,teacher->>'id',concat_ws(' ',school_class->>'grade',school_class->>'section'),
     teacher->>'name',p_values->>'title',booking_date,starts,ends,p_actor) on conflict(id) do nothing;
   if found then return; end if;
  elsif p_action in ('approve_booking','decline_booking') then
   decision:=case when p_action='approve_booking' then 'approved' else 'declined' end;
   if booking.status=decision and booking.decided_by=p_actor and booking.decline_reason is not distinct from p_values->>'reason' then return; end if;
   if booking.status<>'pending' then
    raise exception using errcode='40001',message='This booking has already been reviewed. Reload the schedule.';
   end if;
   update public.academyos_lab_bookings set status=decision,decline_reason=p_values->>'reason',decided_at=now(),decided_by=p_actor where id=booking.id;
   return;
  elsif p_action='cancel_booking' then
   if booking.status='cancelled' then return; end if;
   if booking.status not in ('pending','approved') or booking.school_date<p_today or exists(
    select 1 from public.academyos_lab_issues i where i.workspace_id=p_workspace and i.room_id=room.id and i.booking_id=booking.id
   ) then raise exception using errcode='40001',message='This booking can no longer be cancelled.'; end if;
   update public.academyos_lab_bookings set status='cancelled',cancelled_at=now() where id=booking.id;
   return;
  else
   if booking.status<>'approved' then
    raise exception using errcode='22023',message='Approve the lab booking before issuing equipment.';
   end if;
   select * into equipment from public.academyos_lab_equipment e
    where e.workspace_id=p_workspace and e.room_id=room.id and e.id=chosen_equipment for update;
   if equipment.id is null then raise exception using errcode='22023',message='Choose equipment from this lab.'; end if;
   if exists(select 1 from public.academyos_lab_issues i where i.id=p_id and i.workspace_id=p_workspace and
    i.room_id=room.id and i.booking_id=booking.id and i.equipment_id=equipment.id and i.quantity=amount and i.issued_by=p_actor) then return; end if;
   if amount>equipment.available then raise exception using errcode='40001',message='There is not enough equipment available to issue.'; end if;
   insert into public.academyos_lab_issues(id,workspace_id,room_id,booking_id,equipment_id,quantity,issued_on,issued_by)
    values(p_id,p_workspace,room.id,booking.id,equipment.id,amount,p_today,p_actor) on conflict(id) do nothing;
   if found then
    update public.academyos_lab_equipment set available=available-amount where id=equipment.id;
    return;
   end if;
  end if;
 elsif p_action in ('restock','record_return') then
  if p_action='record_return' then
   select * into issue from public.academyos_lab_issues i where i.workspace_id=p_workspace and i.id=p_id for update;
   chosen_equipment:=issue.equipment_id;
  end if;
  select e.* into equipment from public.academyos_lab_equipment e
   join public.academyos_lab_rooms r on r.workspace_id=e.workspace_id and r.id=e.room_id
   where e.workspace_id=p_workspace and e.id=chosen_equipment and r.kind='science' and r.campus_id=any(staff_campuses) for update of e;
  if equipment.id is null then raise exception using errcode='22023',message='Choose equipment at a campus assigned to you.'; end if;
  if p_action='restock' then
   if exists(select 1 from public.academyos_lab_restocks r where r.id=p_id and r.workspace_id=p_workspace
      and r.equipment_id=equipment.id and r.quantity=amount and r.recorded_by=p_actor) then return; end if;
   if equipment.quantity+amount>100000 then raise exception using errcode='22023',message='Total stock cannot exceed 100,000 units.'; end if;
   insert into public.academyos_lab_restocks(id,workspace_id,room_id,equipment_id,quantity,recorded_by)
    values(p_id,p_workspace,equipment.room_id,equipment.id,amount,p_actor) on conflict(id) do nothing;
   if found then
    update public.academyos_lab_equipment set quantity=quantity+amount,available=available+amount where id=equipment.id;
    return;
   end if;
  else
   if issue.returned_on is not null then
    if issue.damaged=damage and issue.damage_note is not distinct from provided_damage_note then return; end if;
    raise exception using errcode='40001',message='This issue has already been returned. Reload the issue register.';
   end if;
   if damage>issue.quantity then raise exception using errcode='22023',message='The damaged count cannot exceed the issued quantity.'; end if;
   update public.academyos_lab_issues set returned_on=p_today,returned_at=now(),returned_by=p_actor,damaged=damage,damage_note=provided_damage_note
    where id=issue.id;
   update public.academyos_lab_equipment set quantity=quantity-damage,available=available+issue.quantity-damage where id=equipment.id;
   return;
  end if;
 else
  raise exception using errcode='22023',message='Choose a valid lab action.';
 end if;
 raise exception using errcode='40001',message='This request conflicts with a saved record. Reload Science labs.';
end;
$$;

create or replace function public.academyos_write_labs_with_practicals(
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
 p_values:=p_values-'labKind';
 if p_action='save_practical' then
  select configuration into school from public.academyos_workspaces
   where id=p_workspace and revision=p_revision for share;
  if not found then raise exception using errcode='40001',message='School setup changed. Reload Science labs.'; end if;
  if not exists(
   select 1 from public.academyos_lab_rooms r join lateral jsonb_array_elements(school->'campuses') c on c->>'id'=r.campus_id
   where r.workspace_id=p_workspace and r.kind='science' and r.id=room_id_value and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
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

-- Resolve the actual actor before exposing room names or making a booking decision.
create function public.academyos_computer_lab_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_teacher boolean
)
returns public.academyos_workspaces language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
begin
 if p_teacher is false then
  return public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 elsif p_teacher is null then
  raise exception using errcode='42501',message='An active Teacher or School IT assignment is required.';
 end if;
 school:=public.academyos_it_password_reset_staff_scope(p_workspace,p_revision,p_actor,p_member);
 if not exists(
  select 1 from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active' and (
   (school.owner_id is distinct from p_actor and m->>'role'='Teacher') or exists(
    select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
    where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Teacher'
   )
  )
 ) then raise exception using errcode='42501',message='An active Teacher assignment is required.'; end if;
 return school;
end;
$$;

create function public.academyos_read_computer_labs(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_teacher boolean,
 p_campus text,p_view text,p_today date,p_date date,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_computer_lab_scope(p_workspace,p_revision,p_actor,p_member,p_teacher);
 assigned text[];
begin
 if p_page is null or p_page not between 0 and 10000 or p_date is null or p_today is null
  or p_view is null or p_view not in ('bookings','pending') or (p_teacher and (p_view<>'bookings' or p_campus is not null)) then
  raise exception using errcode='22023',message='Choose a valid computer-lab schedule.';
 end if;

 if p_teacher then
  assigned:=array(
   select distinct c->>'campusId' from jsonb_array_elements(school.configuration->'classes') c
   where c->>'campusId' is not null and (c->>'classTeacherId'=p_member or exists(
    select 1 from jsonb_array_elements(c->'subjectTeachers') t where t->>'memberId'=p_member
   ))
  );
 else
  assigned:=array(select public.academyos_approval_campuses(school.configuration,p_member));
  if p_campus is not null then
   if not (p_campus=any(assigned)) then
    raise exception using errcode='42501',message='Choose one of your assigned campuses.';
   end if;
   assigned:=array[p_campus];
  end if;
 end if;

 return (
  with rooms as materialized (
   select r.id,r.name,r.campus_id from public.academyos_lab_rooms r
    where r.workspace_id=p_workspace and r.kind='computer' and r.campus_id=any(assigned)
  ), visible as (
   select b.*,r.name as room_name
   from public.academyos_lab_bookings b join rooms r on r.id=b.room_id
   where b.workspace_id=p_workspace and
    (case when p_view='pending' then b.status='pending' else b.school_date=p_date end) and
    (not p_teacher or (b.requested_by=p_actor and b.teacher_id=p_member))
   order by b.school_date,b.starts_at,b.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by school_date,starts_at,id) as position from visible
  )
  select jsonb_build_object(
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
    from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),'[]'),
   'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'campusId',campus_id) order by name,id) from rooms),'[]'),
   'bookings',coalesce((select jsonb_agg(jsonb_build_object(
    'id',b.id,'roomId',b.room_id,'roomName',b.room_name,'className',b.class_name,'teacherName',b.teacher_name,
    'title',b.title,'date',b.school_date,'startsAt',to_char(b.starts_at,'HH24:MI'),'endsAt',to_char(b.ends_at,'HH24:MI'),
    'status',b.status,'declineReason',b.decline_reason,'canCancel',p_teacher and b.status in ('pending','approved')
   ) order by b.position) from numbered b where b.position<=20),'[]'),
   'hasMore',exists(select 1 from numbered where position>20),
   'computerSummary',case when p_teacher then null else (
    select jsonb_build_object(
     'todayBookings',count(*) filter(where b.school_date=p_today and b.status='approved'),
     'pending',count(*) filter(where b.status='pending'))
    from public.academyos_lab_bookings b join rooms r on r.id=b.room_id
    where b.workspace_id=p_workspace and (b.status='pending' or (b.status='approved' and b.school_date=p_today))
   ) end
  )
 );
end;
$$;

create function public.academyos_write_computer_labs(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_teacher boolean,
 p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
begin
 perform public.academyos_computer_lab_scope(p_workspace,p_revision,p_actor,p_member,p_teacher);
 if p_id is null or p_today is null or p_action is null or
    (p_teacher and p_action not in ('request_booking','cancel_booking')) or
    (not p_teacher and p_action not in ('add_room','approve_booking','decline_booking')) then
  raise exception using errcode='42501',message='This computer-lab action is not available to your role.';
 end if;
 perform public.academyos_write_labs(
  p_workspace,p_revision,p_actor,p_member,p_action,p_id,p_today,
  coalesce(p_values,'{}') || jsonb_build_object('labKind','computer')
 );
end;
$$;

revoke all on function public.academyos_computer_lab_scope(uuid,integer,uuid,text,boolean),
 public.academyos_read_computer_labs(uuid,integer,uuid,text,boolean,text,text,date,date,integer),
 public.academyos_write_computer_labs(uuid,integer,uuid,text,boolean,text,uuid,date,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_computer_lab_scope(uuid,integer,uuid,text,boolean),
 public.academyos_read_computer_labs(uuid,integer,uuid,text,boolean,text,text,date,date,integer),
 public.academyos_write_computer_labs(uuid,integer,uuid,text,boolean,text,uuid,date,jsonb)
 to service_role;

notify pgrst, 'reload schema';
commit;
