begin;

create table public.academyos_hostel_rooms (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 80),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);
create unique index academyos_hostel_room_name
 on public.academyos_hostel_rooms(workspace_id,campus_id,lower(name));

create table public.academyos_hostel_beds (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 room_id uuid not null,
 label text not null check (length(btrim(label)) between 1 and 48),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 unique(workspace_id,campus_id,room_id,id),
 foreign key(workspace_id,campus_id,room_id)
  references public.academyos_hostel_rooms(workspace_id,campus_id,id) on delete cascade
);
create unique index academyos_hostel_bed_label
 on public.academyos_hostel_beds(workspace_id,campus_id,room_id,lower(label));

create table public.academyos_hostel_assignments (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 room_id uuid not null,
 bed_id uuid not null,
 student_id text not null check (length(btrim(student_id)) between 1 and 64),
 assigned_by uuid not null,
 assigned_at timestamptz not null default now(),
 released_by uuid,
 released_at timestamptz,
 check ((released_at is null and released_by is null)
  or (released_at is not null and released_by is not null and released_at>=assigned_at)),
 foreign key(workspace_id,campus_id,room_id,bed_id)
  references public.academyos_hostel_beds(workspace_id,campus_id,room_id,id) on delete cascade
);
create unique index academyos_hostel_occupied_bed
 on public.academyos_hostel_assignments(workspace_id,bed_id) where released_at is null;
create unique index academyos_hostel_resident_assignment
 on public.academyos_hostel_assignments(workspace_id,student_id) where released_at is null;

alter table public.academyos_hostel_rooms enable row level security;
alter table public.academyos_hostel_beds enable row level security;
alter table public.academyos_hostel_assignments enable row level security;
revoke all on public.academyos_hostel_rooms,public.academyos_hostel_beds,public.academyos_hostel_assignments
 from public,anon,authenticated,service_role;
grant select,insert on public.academyos_hostel_rooms,public.academyos_hostel_beds to service_role;
grant select,insert,update(released_by,released_at) on public.academyos_hostel_assignments to service_role;

create function public.academyos_hostel_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns public.academyos_workspaces language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 linked_email text;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School assignments changed. Refresh the hostel register.'; end if;

 select lower(m->>'email') into linked_email from jsonb_array_elements(school.configuration->'members') m
 where m->>'id'=p_member and m->>'status'='Active';
 if not found or p_actor is null then
  raise exception using errcode='42501',message='An active Hostel & meals assignment is required.';
 end if;

 perform 1 from public.academyos_invitations i where i.workspace_id=p_workspace and i.member_id=p_member
  and i.user_id=p_actor and i.email=linked_email and i.status='accepted' for share;

 if (found and exists (
  select 1 from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'role'='Hostel & meals'
 )) or ((found or school.owner_id=p_actor) and exists (
  select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
  where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Hostel & meals'
 )) then return school; end if;

 raise exception using errcode='42501',message='An active Hostel & meals assignment is required.';
end;
$$;

create function public.academyos_read_hostel_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
 p_room uuid,p_view text,p_filter text,p_query text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 room public.academyos_hostel_rooms;
begin
 if p_campus is not null and not (p_campus=any(assigned)) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;
 if p_view is null or p_view not in ('rooms','beds','students') or ((p_view='rooms')<>(p_room is null))
  or p_filter is null or p_filter not in ('all','occupied','free')
  or p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid hostel register view.';
 end if;

 if p_view='rooms' then
  return (
   with occupancy as materialized (
    select r.id,r.campus_id,r.name,count(b.id) as total,count(a.id) as occupied
    from public.academyos_hostel_rooms r
    left join public.academyos_hostel_beds b on b.workspace_id=r.workspace_id and b.campus_id=r.campus_id and b.room_id=r.id
    left join public.academyos_hostel_assignments a on a.workspace_id=b.workspace_id and a.bed_id=b.id and a.released_at is null
    where r.workspace_id=p_workspace and r.campus_id=any(assigned) and (p_campus is null or r.campus_id=p_campus)
    group by r.id
   ), visible as (
    select * from occupancy order by lower(name),id limit 21 offset p_page::bigint*20
   ), numbered as (
    select *,row_number() over(order by lower(name),id) position from visible
   )
   select jsonb_build_object(
    'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
     from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),'[]'),
    'counts',(select jsonb_build_object('rooms',count(*),'beds',coalesce(sum(total),0),
     'occupied',coalesce(sum(occupied),0),'free',coalesce(sum(total-occupied),0)) from occupancy),
    'records',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'campusId',campus_id,
     'total',total,'occupied',occupied,'free',total-occupied) order by position) from numbered where position<=20),'[]'),
    'hasMore',exists(select 1 from numbered where position>20)
   )
  );
 end if;

 select * into room from public.academyos_hostel_rooms r where r.id=p_room and r.workspace_id=p_workspace
  and r.campus_id=any(assigned) and (p_campus is null or r.campus_id=p_campus);
 if not found then raise exception using errcode='42501',message='Choose a hostel room at a campus assigned to you.'; end if;

 if p_view='students' then
  if length(btrim(p_query))<2 then return jsonb_build_object('records','[]'::jsonb); end if;
  return jsonb_build_object('records',(
   select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'reference',s.reference,'assigned',
    exists(select 1 from public.academyos_hostel_assignments a
     where a.workspace_id=p_workspace and a.student_id=s.id and a.released_at is null)
   ) order by lower(s.name),s.id),'[]')
   from public.academyos_department_asset_borrowers(school.configuration,room.campus_id,'student',btrim(p_query),null) s
  ));
 end if;

 return (
  with visible as (
   select b.id,b.label,a.id as assignment_id,a.student_id
   from public.academyos_hostel_beds b left join public.academyos_hostel_assignments a
    on a.workspace_id=b.workspace_id and a.bed_id=b.id and a.released_at is null
   where b.workspace_id=p_workspace and b.campus_id=room.campus_id and b.room_id=room.id
    and (p_filter='all' or (a.id is not null)=(p_filter='occupied'))
   order by lower(b.label),b.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by lower(label),id) position from visible
  )
  select jsonb_build_object(
   'records',coalesce((select jsonb_agg(jsonb_build_object(
    'id',b.id,'label',b.label,'assignmentId',b.assignment_id,'studentName',s.name,'reference',s.reference
   ) order by b.position) from numbered b
   left join lateral (
    select student->>'name' as name, nullif(student->>'admissionNo','') as reference
    from jsonb_array_elements(school.configuration->'students') student
    where student->>'id'=b.student_id
     and public.academyos_certificate_campus(school.configuration,b.student_id)->>'id'=room.campus_id
    limit 1
   ) s on true where b.position<=20),'[]'),
   'hasMore',exists(select 1 from numbered where position>20)
  )
 );
end;
$$;

create function public.academyos_write_hostel_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,
 p_action text,p_id uuid,p_room uuid,p_bed uuid,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 room public.academyos_hostel_rooms;
 campus text:=p_values->>'campusId';
 room_name text:=p_values->>'name';
 bed_label text:=p_values->>'label';
 student_key text:=p_values->>'studentId';
begin
 if p_id is null or p_action is null or p_action not in ('add_room','add_bed','assign','release') then
  raise exception using errcode='22023',message='Choose a valid hostel register action.';
 end if;

 if p_action='add_room' then
  if campus is null or not (campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  insert into public.academyos_hostel_rooms(id,workspace_id,campus_id,name,created_by)
  values(p_id,p_workspace,campus,room_name,p_actor) on conflict do nothing;
  if found or exists(select 1 from public.academyos_hostel_rooms r
   where r.id=p_id and r.workspace_id=p_workspace and r.campus_id=campus and r.name=room_name and r.created_by=p_actor
  ) then return; end if;
  raise exception using errcode='23505',message='A room with that name already exists at this campus.';
 end if;

 select * into room from public.academyos_hostel_rooms r
 where r.id=p_room and r.workspace_id=p_workspace and r.campus_id=any(assigned);
 if not found then raise exception using errcode='42501',message='Choose a hostel room at a campus assigned to you.'; end if;

 if p_action='add_bed' then
  insert into public.academyos_hostel_beds(id,workspace_id,campus_id,room_id,label,created_by)
  values(p_id,p_workspace,room.campus_id,room.id,bed_label,p_actor) on conflict do nothing;
  if found or exists(select 1 from public.academyos_hostel_beds b
   where b.id=p_id and b.workspace_id=p_workspace and b.room_id=room.id and b.label=bed_label and b.created_by=p_actor
  ) then return; end if;
  raise exception using errcode='23505',message='A bed with that label already exists in this room.';
 end if;

 if not exists(select 1 from public.academyos_hostel_beds b where b.id=p_bed and b.workspace_id=p_workspace
  and b.campus_id=room.campus_id and b.room_id=room.id) then
  raise exception using errcode='42501',message='Choose a bed in this hostel room.';
 end if;

 if p_action='release' then
  update public.academyos_hostel_assignments a set released_by=p_actor,released_at=clock_timestamp()
  where a.id=p_id and a.workspace_id=p_workspace and a.campus_id=room.campus_id and a.room_id=room.id
   and a.bed_id=p_bed and a.released_at is null;
  if found or exists(select 1 from public.academyos_hostel_assignments a
   where a.id=p_id and a.workspace_id=p_workspace and a.room_id=room.id and a.bed_id=p_bed and a.released_by=p_actor
  ) then return; end if;
  raise exception using errcode='40001',message='The bed assignment changed. Refresh the room before trying again.';
 end if;

 if student_key is null or not exists(
  select 1 from public.academyos_department_asset_borrowers(school.configuration,room.campus_id,'student','',student_key)
 ) then raise exception using errcode='22023',message='Choose a student enrolled at this campus.'; end if;

 -- The partial unique indexes serialize competing assignments for either the bed or the student.
 insert into public.academyos_hostel_assignments(id,workspace_id,campus_id,room_id,bed_id,student_id,assigned_by)
 values(p_id,p_workspace,room.campus_id,room.id,p_bed,student_key,p_actor) on conflict do nothing;
 if found or exists(select 1 from public.academyos_hostel_assignments a where a.id=p_id
  and a.workspace_id=p_workspace and a.room_id=room.id and a.bed_id=p_bed and a.student_id=student_key and a.assigned_by=p_actor
 ) then return; end if;

 if exists(select 1 from public.academyos_hostel_assignments a
  where a.workspace_id=p_workspace and a.bed_id=p_bed and a.released_at is null) then
  raise exception using errcode='40001',message='This bed is already occupied. Refresh the room to pick a free bed.';
 end if;
 if exists(select 1 from public.academyos_hostel_assignments a
  where a.workspace_id=p_workspace and a.student_id=student_key and a.released_at is null) then
  raise exception using errcode='40001',message='This student already has an active bed assignment.';
 end if;
 raise exception using errcode='40001',message='This bed assignment could not be saved. Refresh the room and try again.';
end;
$$;

revoke all on function public.academyos_hostel_scope(uuid,integer,uuid,text),
 public.academyos_read_hostel_register(uuid,integer,uuid,text,text,uuid,text,text,text,integer),
 public.academyos_write_hostel_register(uuid,integer,uuid,text,text,uuid,uuid,uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_hostel_scope(uuid,integer,uuid,text),
 public.academyos_read_hostel_register(uuid,integer,uuid,text,text,uuid,text,text,text,integer),
 public.academyos_write_hostel_register(uuid,integer,uuid,text,text,uuid,uuid,uuid,jsonb)
 to service_role;

notify pgrst, 'reload schema';
commit;
