begin;

create table public.academyos_facilities_orders (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 title text not null check (length(btrim(title)) between 1 and 100),
 location text not null check (length(btrim(location)) between 1 and 100),
 description text not null check (length(btrim(description)) between 1 and 600),
 priority text not null check (priority in ('routine','normal','urgent')),
 status text not null default 'reported' check (status in ('reported','assigned','resolved','closed')),
 reporter_id uuid references auth.users(id) on delete set null,
 reporter_member_id text not null,
 assigned_to text,
 resolution text check (length(btrim(resolution)) between 1 and 400),
 photo_path text check (length(photo_path)<=250),
 check ((status='reported')=(assigned_to is null)),
 check ((status in ('resolved','closed'))=(resolution is not null)),
 check ((status in ('resolved','closed'))=(photo_path is not null)),
 reported_on date not null,
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id)
);

create table public.academyos_facilities_order_events (
 id uuid primary key,
 workspace_id uuid not null,
 order_id uuid not null,
 action text not null check (action in ('report','assign','resolve','close','reopen')),
 revision integer not null check (revision>0),
 actor_id uuid references auth.users(id) on delete set null,
 actor_member_id text not null,
 detail text,
 photo_path text,
 created_at timestamptz not null default now(),
 unique(workspace_id,order_id,revision),
 foreign key(workspace_id,order_id) references public.academyos_facilities_orders(workspace_id,id) on delete cascade
);

create index academyos_facilities_queue on public.academyos_facilities_orders(workspace_id,campus_id,status,reported_on,id);
create index academyos_facilities_reporter on public.academyos_facilities_orders(workspace_id,reporter_id,updated_at desc,id);
alter table public.academyos_facilities_orders enable row level security;
alter table public.academyos_facilities_order_events enable row level security;
revoke all on public.academyos_facilities_orders,public.academyos_facilities_order_events from public,anon,authenticated,service_role;
grant select,insert,update(priority,status,assigned_to,resolution,photo_path,revision,updated_at)
 on public.academyos_facilities_orders to service_role;
grant select,insert on public.academyos_facilities_order_events to service_role;

create function public.academyos_facilities_campuses(p_school jsonb,p_member text,p_view text)
returns table(id text,name text) language sql stable security invoker set search_path=''
as $$
 select c->>'id',c->>'name' from jsonb_array_elements(p_school->'campuses') c
 where p_view='summary'
  or c->>'inChargeId'=p_member or (c->'staffIds') ? p_member
  or (p_view='mine' and exists(
   select 1 from jsonb_array_elements(coalesce(p_school->'classes','[]'::jsonb)) cls
    where cls->>'campusId'=c->>'id' and (cls->>'classTeacherId'=p_member or exists(
     select 1 from jsonb_array_elements(coalesce(cls->'subjectTeachers','[]'::jsonb)) t where t->>'memberId'=p_member
    ))
  ));
$$;

create function public.academyos_facilities_assignees(p_workspace uuid,p_school jsonb,p_campus text)
returns table(id text,name text) language sql stable security invoker set search_path=''
as $$
 select m->>'id',m->>'name' from jsonb_array_elements(p_school->'members') m
 where m->>'status'='Active' and (
  exists(
   select 1 from public.academyos_invitations i
    where i.workspace_id=p_workspace and i.member_id=m->>'id' and i.email=lower(m->>'email')
     and i.status='accepted' and i.user_id is not null and (
      m->>'role'='Facilities & Stores' or exists(
       select 1 from jsonb_array_elements(coalesce(p_school->'roleAssignments','[]'::jsonb)) r
        where r->>'memberId'=m->>'id' and r->>'userId'=i.user_id::text and (r->'roles') ? 'Facilities & Stores'
      )
     )
  ) or exists(
   select 1 from public.academyos_workspaces w
   cross join jsonb_array_elements(coalesce(p_school->'roleAssignments','[]'::jsonb)) r
   where w.id=p_workspace and r->>'memberId'=m->>'id' and r->>'userId'=w.owner_id::text and (r->'roles') ? 'Facilities & Stores'
  )
 ) and exists(
   select 1 from public.academyos_facilities_campuses(p_school,m->>'id','facilities') c where c.id=p_campus
  );
$$;

create function public.academyos_read_facilities(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_view text,p_campus text,
 p_filter text,p_page integer,p_today date,p_id uuid
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 staff jsonb:='[]';
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload maintenance requests.'; end if;
 if p_view not in ('mine','facilities','summary') or (p_view='summary')<>(p_member is null) then
  raise exception using errcode='22023',message='Choose a valid maintenance view.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id),'[]'),
  coalesce(array_agg(c.id),array[]::text[]) into campuses,campus_ids
 from public.academyos_facilities_campuses(school,p_member,p_view) c;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object('campusId',c.id,'open',counts.open,'urgent',counts.urgent,
   'older',counts.older,'awaiting',counts.awaiting,'oldest',counts.oldest) order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text)
  cross join lateral (
   select count(*) filter(where o.status in ('reported','assigned')) open,
    count(*) filter(where o.status in ('reported','assigned') and o.priority='urgent') urgent,
    count(*) filter(where o.status in ('reported','assigned') and o.reported_on<=p_today-7) older,
    count(*) filter(where o.status='resolved') awaiting,
    min(o.reported_on) filter(where o.status in ('reported','assigned')) oldest
   from public.academyos_facilities_orders o where o.workspace_id=p_workspace and o.campus_id=c.id
  ) counts
  where p_campus is null or p_campus=c.id;
 else
  if p_view='facilities' and p_id is null then
   select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'campusId',c.id) order by a.name,a.id),'[]') into staff
   from unnest(campus_ids) c(id) cross join lateral public.academyos_facilities_assignees(p_workspace,school,c.id) a
   where p_campus is null or p_campus=c.id;
  end if;

  with visible as (
   select o.*,(case when o.priority='urgent' and o.status in ('reported','assigned') then 0 else 1 end) urgency
   from public.academyos_facilities_orders o
   where o.workspace_id=p_workspace and o.campus_id=any(campus_ids) and (p_campus is null or o.campus_id=p_campus)
    and (p_view='facilities' or o.reporter_id=p_actor)
    and (p_id is null or o.id=p_id)
    and (p_id is not null or p_filter='all' or (p_filter='open' and o.status in ('reported','assigned'))
      or (p_filter='resolved' and o.status='resolved') or (p_filter='closed' and o.status='closed'))
   order by urgency,o.updated_at desc,o.id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by urgency,updated_at desc,id) n from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'campusId',o.campus_id,'title',o.title,'location',o.location,
   'description',o.description,'priority',o.priority,'status',o.status,'date',o.reported_on,'revision',o.revision,
   'assignedTo',o.assigned_to,'hasPhoto',o.photo_path is not null,'resolution',o.resolution,
   'photoPath',case when p_id is not null then o.photo_path end,
   'reporter',(select m->>'name' from jsonb_array_elements(school->'members') m where m->>'id'=o.reporter_member_id limit 1),
   'assignee',(select m->>'name' from jsonb_array_elements(school->'members') m where m->>'id'=o.assigned_to limit 1),
   'history',(select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'detail',e.detail,'at',e.created_at)
     order by e.revision desc),'[]') from (
      select e.action,e.detail,e.created_at,e.revision from public.academyos_facilities_order_events e
      where e.workspace_id=p_workspace and e.order_id=o.id order by e.revision desc limit 6
   ) e)
  ) order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered o;
 end if;

 return jsonb_build_object('campuses',campuses,'staff',staff,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_facilities(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_request uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 work_order public.academyos_facilities_orders;
 campus text;
 view_kind text;
 status_value text;
 priority_value text:=p_values->>'priority';
 assignee text:=p_values->>'assignee';
 note text:=p_values->>'note';
 photo text:=p_values->>'photo';
 expected_revision integer:=(p_values->>'revision')::integer;
 event_revision integer:=1;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload maintenance requests.'; end if;
 if p_action not in ('report','assign','resolve','close','reopen') or p_member is null then
  raise exception using errcode='22023',message='Choose a valid maintenance action.';
 end if;
 view_kind:=case when p_action in ('assign','resolve') then 'facilities' else 'mine' end;

 if p_action='report' then
  campus:=p_values->>'campusId';
 else
  select * into work_order from public.academyos_facilities_orders where workspace_id=p_workspace and id=p_id;
  campus:=work_order.campus_id;
 end if;
 if campus is null or not exists(select 1 from public.academyos_facilities_campuses(school,p_member,view_kind) c where c.id=campus)
  or (view_kind='mine' and p_action<>'report' and work_order.reporter_id is distinct from p_actor) then
  raise exception using errcode='22023',message='Choose a maintenance request you can access.';
 end if;

 if exists(select 1 from public.academyos_facilities_order_events e where e.id=p_request and e.workspace_id=p_workspace
  and e.order_id=p_id and e.actor_id=p_actor and e.action=p_action
  and (p_action<>'resolve' or e.photo_path=photo)) then return; end if;

 if p_action='report' then
  insert into public.academyos_facilities_orders(id,workspace_id,campus_id,title,location,description,priority,reporter_id,reporter_member_id,reported_on)
   values(p_id,p_workspace,campus,p_values->>'title',p_values->>'location',p_values->>'description',priority_value,p_actor,p_member,p_today);
 else
  if work_order.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This work order changed. Reload before updating it.';
  end if;
  priority_value:=work_order.priority;
  assignee:=work_order.assigned_to;
  if p_action='assign' and work_order.status in ('reported','assigned') then
   assignee:=p_values->>'assignee';
   if not exists(select 1 from public.academyos_facilities_assignees(p_workspace,school,campus) a where a.id=assignee) then
    raise exception using errcode='22023',message='Choose an active Facilities staff member at this campus.';
   end if;
   priority_value:=p_values->>'priority';
   status_value:='assigned';
   select a.name into note from public.academyos_facilities_assignees(p_workspace,school,campus) a where a.id=assignee;
  elsif p_action='resolve' and work_order.status='assigned' then
   if note is null or length(btrim(note)) not between 1 and 400 or photo is null or photo not in (
    p_workspace::text||'/facilities/'||p_id::text||'/'||p_request::text||'.jpg',
    p_workspace::text||'/facilities/'||p_id::text||'/'||p_request::text||'.png',
    p_workspace::text||'/facilities/'||p_id::text||'/'||p_request::text||'.webp'
   ) then raise exception using errcode='22023',message='Add a resolution note and completion photo.'; end if;
   status_value:='resolved';
  elsif p_action='close' and work_order.status='resolved' then
   status_value:='closed';
  elsif p_action='reopen' and work_order.status='resolved' then
   if note is null or length(btrim(note)) not between 1 and 400 then
    raise exception using errcode='22023',message='Explain what still needs attention.'; end if;
   status_value:='reported';
   assignee:=null;
  else
   raise exception using errcode='40001',message='This work order is not ready for that action.';
  end if;
  event_revision:=work_order.revision+1;
  update public.academyos_facilities_orders set status=status_value,priority=priority_value,assigned_to=assignee,
   resolution=case when status_value='resolved' then note when status_value='closed' then work_order.resolution end,
   photo_path=case when status_value='resolved' then photo when status_value='closed' then work_order.photo_path end,
   revision=event_revision,updated_at=now() where workspace_id=p_workspace and id=p_id;
 end if;

 insert into public.academyos_facilities_order_events(id,workspace_id,order_id,action,revision,actor_id,actor_member_id,detail,photo_path)
  values(p_request,p_workspace,p_id,p_action,event_revision,p_actor,p_member,note,case when p_action='resolve' then photo end);
end;
$$;

revoke execute on function public.academyos_facilities_campuses(jsonb,text,text),public.academyos_facilities_assignees(uuid,jsonb,text),
 public.academyos_read_facilities(uuid,integer,uuid,text,text,text,text,integer,date,uuid),
 public.academyos_write_facilities(uuid,integer,uuid,text,text,uuid,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_facilities_campuses(jsonb,text,text),public.academyos_facilities_assignees(uuid,jsonb,text),
 public.academyos_read_facilities(uuid,integer,uuid,text,text,text,text,integer,date,uuid),
 public.academyos_write_facilities(uuid,integer,uuid,text,text,uuid,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
