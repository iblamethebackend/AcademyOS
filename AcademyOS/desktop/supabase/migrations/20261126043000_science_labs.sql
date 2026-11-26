begin;

create table public.academyos_lab_rooms (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 80),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique (workspace_id,id)
);
create unique index academyos_lab_room_name on public.academyos_lab_rooms(workspace_id,campus_id,lower(name));

create table public.academyos_lab_bookings (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 class_id text not null check (length(class_id) between 1 and 64),
 teacher_id text not null check (length(teacher_id) between 1 and 64),
 class_name text not null,
 teacher_name text not null,
 title text not null check (length(btrim(title)) between 1 and 120),
 school_date date not null,
 starts_at time not null,
 ends_at time not null check (ends_at>starts_at),
 status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
 decline_reason text check (length(btrim(decline_reason)) between 1 and 240),
 requested_at timestamptz not null default now(),
 requested_by uuid references auth.users(id) on delete set null,
 decided_at timestamptz,
 decided_by uuid references auth.users(id) on delete set null,
 cancelled_at timestamptz,
 check ((status='declined')=(decline_reason is not null)),
 foreign key (workspace_id,room_id) references public.academyos_lab_rooms(workspace_id,id) on delete cascade,
 unique (workspace_id,room_id,id)
);
create index academyos_lab_bookings_by_day on public.academyos_lab_bookings(workspace_id,school_date,starts_at,id);
create index academyos_lab_bookings_by_requester on public.academyos_lab_bookings(workspace_id,requested_by,school_date,starts_at,id);

create table public.academyos_lab_equipment (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 name text not null check (length(btrim(name)) between 1 and 100),
 code text not null check (length(btrim(code)) between 1 and 48),
 quantity integer not null check (quantity between 0 and 100000),
 available integer not null check (available between 0 and quantity),
 minimum integer not null check (minimum between 0 and 100000),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 foreign key (workspace_id,room_id) references public.academyos_lab_rooms(workspace_id,id) on delete cascade,
 unique (workspace_id,room_id,id)
);
create unique index academyos_lab_equipment_code on public.academyos_lab_equipment(workspace_id,lower(code));
create index academyos_lab_equipment_room on public.academyos_lab_equipment(workspace_id,room_id,lower(name),id);

create table public.academyos_lab_issues (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 booking_id uuid not null,
 equipment_id uuid not null,
 quantity integer not null check (quantity between 1 and 100000),
 issued_on date not null,
 issued_at timestamptz not null default now(),
 issued_by uuid references auth.users(id) on delete set null,
 returned_on date check (returned_on>=issued_on),
 returned_at timestamptz,
 returned_by uuid references auth.users(id) on delete set null,
 damaged integer check (damaged between 0 and quantity),
 damage_note text check (length(btrim(damage_note)) between 1 and 240),
 check ((returned_at is null)=(returned_on is null) and (returned_on is null)=(damaged is null)),
 check ((coalesce(damaged,0)>0)=(damage_note is not null)),
 foreign key (workspace_id,room_id,booking_id) references public.academyos_lab_bookings(workspace_id,room_id,id) on delete cascade,
 foreign key (workspace_id,room_id,equipment_id) references public.academyos_lab_equipment(workspace_id,room_id,id) on delete cascade
);
create index academyos_lab_issues_booking on public.academyos_lab_issues(workspace_id,room_id,booking_id);
create index academyos_lab_issues_history on public.academyos_lab_issues(workspace_id,issued_at desc,id);

create table public.academyos_lab_restocks (
 id uuid primary key,
 workspace_id uuid not null,
 room_id uuid not null,
 equipment_id uuid not null,
 quantity integer not null check (quantity between 1 and 100000),
 recorded_by uuid references auth.users(id) on delete set null,
 recorded_at timestamptz not null default now(),
 foreign key (workspace_id,room_id,equipment_id) references public.academyos_lab_equipment(workspace_id,room_id,id) on delete cascade
);

alter table public.academyos_lab_rooms enable row level security;
alter table public.academyos_lab_bookings enable row level security;
alter table public.academyos_lab_equipment enable row level security;
alter table public.academyos_lab_issues enable row level security;
alter table public.academyos_lab_restocks enable row level security;
revoke all on public.academyos_lab_rooms,public.academyos_lab_bookings,public.academyos_lab_equipment,
 public.academyos_lab_issues,public.academyos_lab_restocks from public,anon,authenticated;
grant select,insert on public.academyos_lab_rooms,public.academyos_lab_restocks to service_role;
grant select,insert,update(status,decline_reason,decided_at,decided_by,cancelled_at) on public.academyos_lab_bookings to service_role;
grant select,insert,update(quantity,available) on public.academyos_lab_equipment to service_role;
grant select,insert,update(returned_on,returned_at,returned_by,damaged,damage_note) on public.academyos_lab_issues to service_role;

create function public.academyos_read_labs(
 p_workspace uuid,p_campuses text[],p_view text,p_date date,p_page integer,p_requester uuid,p_room uuid,p_query text
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with rooms as materialized (
  select id,name,campus_id from public.academyos_lab_rooms
   where workspace_id=p_workspace and campus_id=any(p_campuses)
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
   where p_view='bookings' and b.workspace_id=p_workspace and b.school_date=p_date and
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

create function public.academyos_write_labs(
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
  insert into public.academyos_lab_rooms(id,workspace_id,campus_id,name,created_by)
   values(p_id,p_workspace,campus->>'id',p_values->>'name',p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_lab_rooms r where r.id=p_id and r.workspace_id=p_workspace
    and r.campus_id=campus->>'id' and r.name=p_values->>'name' and r.created_by=p_actor) then return; end if;
 elsif p_action='add_equipment' then
  select * into room from public.academyos_lab_rooms r where r.id=chosen_room and r.workspace_id=p_workspace;
  if not coalesce(room.campus_id=any(staff_campuses),false) then
   raise exception using errcode='22023',message='Choose a lab at a campus assigned to you.';
  end if;
  insert into public.academyos_lab_equipment(id,workspace_id,room_id,name,code,quantity,available,minimum,created_by)
   values(p_id,p_workspace,room.id,p_values->>'name',p_values->>'code',amount,amount,minimum,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_lab_equipment e where e.id=p_id and e.workspace_id=p_workspace
    and e.room_id=room.id and e.name=p_values->>'name' and e.code=p_values->>'code' and e.created_by=p_actor) then return; end if;
 elsif p_action in ('request_booking','approve_booking','decline_booking','cancel_booking','issue') then
  if p_action='request_booking' then
   select * into room from public.academyos_lab_rooms r where r.id=chosen_room and r.workspace_id=p_workspace;
  else
   select * into booking from public.academyos_lab_bookings b
    where b.id=coalesce(chosen_booking,p_id) and b.workspace_id=p_workspace for update;
   select * into room from public.academyos_lab_rooms r where r.id=booking.room_id and r.workspace_id=p_workspace;
   if (p_action='cancel_booking' and booking.requested_by is distinct from p_actor) or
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
   where e.workspace_id=p_workspace and e.id=chosen_equipment and r.campus_id=any(staff_campuses) for update of e;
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

revoke all on function public.academyos_read_labs(uuid,text[],text,date,integer,uuid,uuid,text),
 public.academyos_write_labs(uuid,integer,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_labs(uuid,text[],text,date,integer,uuid,uuid,text),
 public.academyos_write_labs(uuid,integer,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
