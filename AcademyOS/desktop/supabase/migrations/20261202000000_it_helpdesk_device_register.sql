begin;

create table public.academyos_it_tickets (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 title text not null check (length(btrim(title)) between 1 and 120),
 description text not null check (length(btrim(description)) between 1 and 1200),
 priority text not null check (priority in ('low','normal','high','urgent')),
 status text not null check (status in ('open','in_progress','resolved')),
 assignee_id text check (length(btrim(assignee_id)) between 1 and 64),
 resolution text check (length(btrim(resolution)) between 1 and 1200),
 check ((status='resolved')=(resolution is not null)),
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create index academyos_it_ticket_queue on public.academyos_it_tickets(workspace_id,campus_id,status,updated_at desc,id);

create table public.academyos_it_devices (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 asset_tag text not null check (length(btrim(asset_tag)) between 1 and 60),
 name text not null check (length(btrim(name)) between 1 and 120),
 device_type text not null check (length(btrim(device_type)) between 1 and 80),
 serial_number text check (length(btrim(serial_number)) between 1 and 100),
 location text not null check (length(btrim(location)) between 1 and 120),
 warranty_until date,
 status text not null check (status in ('in_service','needs_repair','out_of_service','retired')),
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
create unique index academyos_it_device_tag on public.academyos_it_devices(workspace_id,campus_id,lower(btrim(asset_tag)));
create index academyos_it_device_register on public.academyos_it_devices(workspace_id,campus_id,status,lower(name),id);

alter table public.academyos_it_tickets enable row level security;
alter table public.academyos_it_devices enable row level security;
revoke all on public.academyos_it_tickets,public.academyos_it_devices from public,anon,authenticated,service_role;
grant select,insert,update(title,description,priority,status,assignee_id,resolution,revision,updated_by,updated_at)
 on public.academyos_it_tickets to service_role;
grant select,insert,update(asset_tag,name,device_type,serial_number,location,warranty_until,status,revision,updated_by,updated_at)
 on public.academyos_it_devices to service_role;

create function public.academyos_it_staff(p_school public.academyos_workspaces)
returns table(member_id text,actor_id uuid,member_name text)
language sql stable security invoker set search_path=''
as $$
 select distinct m.value->>'id',i.user_id,m.value->>'name'
 from jsonb_array_elements(p_school.configuration->'members') m
 join public.academyos_invitations i on i.workspace_id=p_school.id
  and i.member_id=m.value->>'id' and i.email=lower(m.value->>'email')
  and i.status='accepted' and i.user_id is not null
 where m.value->>'status'='Active' and (m.value->>'role'='School IT' or exists(
  select 1 from jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
  where a.value->>'memberId'=i.member_id and a.value->>'userId'=i.user_id::text and a.value->'roles' ? 'School IT'
 ))
 union
 select m.value->>'id',p_school.owner_id,m.value->>'name'
 from jsonb_array_elements(p_school.configuration->'members') m
 join jsonb_array_elements(coalesce(p_school.configuration->'roleAssignments','[]'::jsonb)) a
  on a.value->>'memberId'=m.value->>'id'
 where m.value->>'status'='Active' and a.value->>'userId'=p_school.owner_id::text and a.value->'roles' ? 'School IT';
$$;

create function public.academyos_it_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns public.academyos_workspaces language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
begin
 select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School assignments changed. Refresh and try again.'; end if;
 perform 1 from public.academyos_invitations
 where workspace_id=p_workspace and member_id=p_member and user_id=p_actor and status='accepted' for share;
 if not exists(select 1 from public.academyos_it_staff(school) s where s.member_id=p_member and s.actor_id=p_actor) then
  raise exception using errcode='42501',message='An active School IT assignment is required.';
 end if;
 return school;
end;
$$;

create function public.academyos_read_it_dashboard(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_view text,p_status text,p_query text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
 campuses jsonb;
 counts jsonb;
 records jsonb;
 has_more boolean;
begin
 if p_campus is not null and not (p_campus=any(assigned)) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 if p_view is null or p_status is null or p_page is null or p_page not between 0 and 10000
   or p_view not in ('tickets','devices')
   or (p_view='tickets' and p_status not in ('active','all','open','in_progress','resolved'))
   or (p_view='devices' and p_status not in ('all','in_service','needs_repair','out_of_service','retired')) then
  raise exception using errcode='22023',message='Choose a valid IT view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c.value->>'id','name',c.value->>'name','technicians',staff.technicians)
  order by c.value->>'name',c.value->>'id'),'[]') into campuses
 from jsonb_array_elements(school.configuration->'campuses') c
 cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object('id',members.member_id,'name',members.member_name)
   order by members.member_name,members.member_id),'[]') technicians
  from (select distinct s.member_id,s.member_name from public.academyos_it_staff(school) s
   where c.value->>'id' in (select public.academyos_approval_campuses(school.configuration,s.member_id))) members
 ) staff where c.value->>'id'=any(assigned);

 select jsonb_build_object('openTickets',count(*),'urgentTickets',count(*) filter(where priority='urgent')) into counts
 from public.academyos_it_tickets
 where workspace_id=p_workspace and campus_id=any(assigned) and (p_campus is null or campus_id=p_campus) and status<>'resolved';
 select counts || jsonb_build_object('inService',count(*) filter(where status='in_service'),
  'needsRepair',count(*) filter(where status='needs_repair'),'outOfService',count(*) filter(where status='out_of_service'),
  'retired',count(*) filter(where status='retired')) into counts
 from public.academyos_it_devices
 where workspace_id=p_workspace and campus_id=any(assigned) and (p_campus is null or campus_id=p_campus);

 if p_view='tickets' then
  with visible as (
   select t.*,case priority when 'urgent' then 1 when 'high' then 2 when 'normal' then 3 else 4 end urgency
   from public.academyos_it_tickets t
   where workspace_id=p_workspace and campus_id=any(assigned) and (p_campus is null or campus_id=p_campus)
    and (p_status='all' or p_status=status or (p_status='active' and status<>'resolved'))
    and strpos(lower(title || ' ' || description),lower(coalesce(p_query,'')))>0
   order by urgency,updated_at desc,id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by urgency,updated_at desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'campusId',t.campus_id,'title',t.title,'description',t.description,
   'priority',t.priority,'status',t.status,'assigneeId',t.assignee_id,'assigneeName',tech.name,'resolution',t.resolution,
   'revision',t.revision) order by t.n) filter(where t.n<=20),'[]'),count(*)>20 into records,has_more
  from numbered t left join lateral (
   select s.name from jsonb_to_recordset(campuses) c(id text,technicians jsonb)
   cross join lateral jsonb_to_recordset(c.technicians) s(id text,name text)
   where c.id=t.campus_id and s.id=t.assignee_id limit 1
  ) tech on true;
 else
  with visible as (
   select d.* from public.academyos_it_devices d
   where workspace_id=p_workspace and campus_id=any(assigned) and (p_campus is null or campus_id=p_campus)
    and (p_status='all' or p_status=status)
    and strpos(lower(concat_ws(' ',name,asset_tag,device_type,serial_number,location)),lower(coalesce(p_query,'')))>0
   order by status='retired',lower(name),id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by status='retired',lower(name),id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'campusId',d.campus_id,'assetTag',d.asset_tag,'name',d.name,
   'deviceType',d.device_type,'serialNumber',d.serial_number,'location',d.location,'warrantyUntil',d.warranty_until,
   'status',d.status,'revision',d.revision) order by d.n) filter(where d.n<=20),'[]'),count(*)>20 into records,has_more
  from numbered d;
 end if;
 return jsonb_build_object('campuses',campuses,'counts',counts,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_save_it_ticket(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_campus text,p_expected integer,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 campus text;
 ticket public.academyos_it_tickets;
 assignee text:=p_values->>'assigneeId';
begin
 select * into ticket from public.academyos_it_tickets
 where id=p_id and workspace_id=p_workspace for update;
 campus:=case when p_expected is null then p_campus else ticket.campus_id end;
 if campus is null or not exists(select 1 from public.academyos_approval_campuses(school.configuration,p_member) c(id) where c.id=campus) then
  raise exception using errcode='42501',message='Choose a ticket at an assigned campus.';
 end if;

 if ticket.id is not null and ticket.campus_id=campus and
  (ticket.title,ticket.description,ticket.priority,ticket.status,ticket.assignee_id,ticket.resolution) is not distinct from
  (p_values->>'title',p_values->>'description',p_values->>'priority',p_values->>'status',assignee,p_values->>'resolution')
  and (p_expected is not null or ticket.created_by=p_actor) then return; end if;

 if p_expected is not null and ticket.revision is distinct from p_expected then
  raise exception using errcode='40001',message='This ticket changed. Refresh and try again.';
 end if;
 if assignee is not null and assignee is distinct from ticket.assignee_id then
  perform 1 from public.academyos_invitations
   where workspace_id=p_workspace and member_id=assignee and status='accepted' for share;
  if not exists(select 1 from public.academyos_it_staff(school) s where s.member_id=assignee
   and campus in (select public.academyos_approval_campuses(school.configuration,s.member_id))) then
   raise exception using errcode='22023',message='Assign the ticket to active IT staff at this campus.';
  end if;
 end if;

 if p_expected is null then
  insert into public.academyos_it_tickets(id,workspace_id,campus_id,title,description,priority,status,assignee_id,resolution,created_by,updated_by)
  values(p_id,p_workspace,campus,p_values->>'title',p_values->>'description',p_values->>'priority',p_values->>'status',assignee,
   p_values->>'resolution',p_actor,p_actor);
 else
  update public.academyos_it_tickets set title=p_values->>'title',description=p_values->>'description',priority=p_values->>'priority',
   status=p_values->>'status',assignee_id=assignee,resolution=p_values->>'resolution',revision=revision+1,updated_by=p_actor,updated_at=now()
  where id=p_id and workspace_id=p_workspace;
 end if;
end;
$$;

create function public.academyos_save_it_device(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_id uuid,p_campus text,p_expected integer,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_it_scope(p_workspace,p_revision,p_actor,p_member);
 campus text;
 device public.academyos_it_devices;
 warranty date:=(p_values->>'warrantyUntil')::date;
begin
 select * into device from public.academyos_it_devices
 where id=p_id and workspace_id=p_workspace for update;
 campus:=case when p_expected is null then p_campus else device.campus_id end;
 if campus is null or not exists(select 1 from public.academyos_approval_campuses(school.configuration,p_member) c(id) where c.id=campus) then
  raise exception using errcode='42501',message='Choose a device at an assigned campus.';
 end if;
 if device.id is not null and device.campus_id=campus and
  (device.asset_tag,device.name,device.device_type,device.serial_number,device.location,device.warranty_until,device.status)
  is not distinct from (p_values->>'assetTag',p_values->>'name',p_values->>'deviceType',p_values->>'serialNumber',
   p_values->>'location',warranty,p_values->>'status') and (p_expected is not null or device.created_by=p_actor) then return; end if;
 if p_expected is not null and device.revision is distinct from p_expected then
  raise exception using errcode='40001',message='This device changed. Refresh and try again.';
 end if;

 if p_expected is null then
  insert into public.academyos_it_devices(id,workspace_id,campus_id,asset_tag,name,device_type,serial_number,location,warranty_until,
   status,created_by,updated_by)
  values(p_id,p_workspace,campus,p_values->>'assetTag',p_values->>'name',p_values->>'deviceType',p_values->>'serialNumber',
   p_values->>'location',warranty,p_values->>'status',p_actor,p_actor);
 else
  update public.academyos_it_devices set asset_tag=p_values->>'assetTag',name=p_values->>'name',device_type=p_values->>'deviceType',
   serial_number=p_values->>'serialNumber',location=p_values->>'location',warranty_until=warranty,status=p_values->>'status',
   revision=revision+1,updated_by=p_actor,updated_at=now()
  where id=p_id and workspace_id=p_workspace;
 end if;
end;
$$;

revoke all on function public.academyos_it_staff(public.academyos_workspaces),
 public.academyos_it_scope(uuid,integer,uuid,text),
 public.academyos_read_it_dashboard(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_save_it_ticket(uuid,integer,uuid,text,uuid,text,integer,jsonb),
 public.academyos_save_it_device(uuid,integer,uuid,text,uuid,text,integer,jsonb)
 from public,anon,authenticated;
grant execute on function public.academyos_it_staff(public.academyos_workspaces),
 public.academyos_it_scope(uuid,integer,uuid,text),
 public.academyos_read_it_dashboard(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_save_it_ticket(uuid,integer,uuid,text,uuid,text,integer,jsonb),
 public.academyos_save_it_device(uuid,integer,uuid,text,uuid,text,integer,jsonb)
 to service_role;

commit;
