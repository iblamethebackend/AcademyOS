begin;

alter table public.academyos_custom_department_records
  drop constraint custom_department_record_fields,
  add constraint custom_department_record_fields check ((
    (tool='register' and status in ('active','archived') and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='requests' and (status in ('new','in_progress','resolved','cancelled')
      or (status in ('pending_approval','approved','declined') and due_on is null))
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='inventory' and status in ('active','archived') and due_on is null
      and quantity is not null and quantity>=0 and minimum_stock is not null and minimum_stock>=0
      and stock_condition is not null and stock_condition in ('good','fair','damaged'))
    -- Pipeline cases use the stable stage ID as their status.
    or (tool='pipeline' and status ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='roster' and status='active' and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='compliance' and status in ('expiry','inspection')
      and (due_on is not null or status='inspection')
      and quantity is null and minimum_stock is null and stock_condition is null)
  ) and ticket_priority is null and ticket_assignee_id is null and ticket_resolution is null
    or (tool='tickets' and status in ('open','in_progress','resolved')
      and quantity is null and minimum_stock is null and stock_condition is null and due_on is null
      and length(btrim(notes, E' \t\n\r')) between 1 and 1200
      and ticket_priority is not null and ticket_priority in ('low','normal','high','urgent')
      and (ticket_assignee_id is null or length(ticket_assignee_id) between 1 and 64)
      and ((status<>'resolved' and ticket_resolution is null)
        or (status='resolved' and ticket_resolution is not null
          and length(btrim(ticket_resolution, E' \t\n\r')) between 1 and 1200)))
  );

create table public.academyos_custom_department_group_members (
  group_id uuid not null references public.academyos_custom_department_records(id) on delete cascade,
  student_id text not null check (length(student_id) between 1 and 64),
  added_by uuid not null,
  added_at timestamptz not null default clock_timestamp(),
  primary key (group_id,student_id)
);
alter table public.academyos_custom_department_group_members enable row level security;
revoke all on public.academyos_custom_department_group_members from public,anon,authenticated,service_role;

create unique index academyos_custom_department_roster_names
  on public.academyos_custom_department_records(workspace_id,department_id,campus_id,lower(title)) where tool='roster';

create or replace function public.academyos_custom_department_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  department jsonb;
  campuses jsonb;
  linked boolean;
  zone text;
begin
  select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  if not found then
    raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
  end if;

  select m into member from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active';
  if member is null or p_actor is null then
    raise exception using errcode='42501',message='An active department assignment is required.';
  end if;

  perform 1 from public.academyos_invitations i
  where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_actor
    and i.email=lower(member->>'email') and i.status='accepted' for share;
  linked:=found;
  if not coalesce((linked and member->>'role'<>'School Admin' and p_actor<>school.owner_id) or (
    (linked or p_actor=school.owner_id) and exists(
      select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
      where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Department staff'
    )
  ),false) then
    raise exception using errcode='42501',message='An active department staff assignment is required.';
  end if;

  select d into department from jsonb_array_elements(school.configuration->'departments') d
    where d->>'id'=member->>'departmentId' and d->>'templateId'='custom'
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests','inventory','bookings','pipeline','tickets','compliance','roster'];
  if department is null then
    raise exception using errcode='42501',message='Ask School Admin to assign you to a custom department with tools enabled.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    into campuses from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member));
  if (department->'customTools') ?| array['loans','bookings','compliance'] then
    zone:=coalesce((select name from pg_timezone_names where name=school.configuration->'school'->>'timezone'),'Asia/Kolkata');
  end if;
  return jsonb_build_object('departmentId',department->>'id','department',department->>'name',
    'tools',department->'customTools','campuses',campuses,
    'bookingResources',coalesce(department->'bookingResources','[]'),
    'pipelineStages',coalesce(department->'pipelineStages','[]'),
    'timezone',zone,'today',case when zone is not null then (statement_timestamp() at time zone zone)::date end);
end;
$$;

create or replace function public.academyos_read_custom_department(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  campus text:=coalesce(p_campus,scope->'campuses'->0->>'id');
  tool_key text:=coalesce(p_tool,case when (scope->'tools') ? 'register' then 'register'
    when (scope->'tools') ? 'requests' then 'requests'
    when (scope->'tools') ? 'inventory' then 'inventory'
    when (scope->'tools') ? 'bookings' then 'bookings'
    when (scope->'tools') ? 'pipeline' then 'pipeline'
    when (scope->'tools') ? 'tickets' then 'tickets'
    when (scope->'tools') ? 'compliance' then 'compliance' else 'roster' end);
  record_list jsonb;
  counts jsonb;
  has_more boolean;
  loans_enabled boolean:=(scope->'tools') ?& array['inventory','loans'];
  school_today date:=(scope->>'today')::date;
  loan_counts jsonb:='{"issued":0,"overdue":0}';
  calendar_enabled boolean:=(scope->'tools') ? 'bookings';
  today_bookings bigint:=0;
  local_now timestamp:=(statement_timestamp() at time zone (scope->>'timezone'));
  resources jsonb;
  bookings jsonb;
  stage_counts jsonb;
  ticket_assignees jsonb;
  ticket_counts jsonb:='{}';
  compliance_counts jsonb:='{}';
  roster_counts jsonb:='{}';
  group_sizes jsonb;
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory','loans','bookings','pipeline','approvals','tickets','compliance','roster')
    or not ((scope->'tools') ? tool_key) or (tool_key='loans' and not loans_enabled)
    or (tool_key='approvals' and not ((scope->'tools') ? 'requests')) then
    raise exception using errcode='42501',message='This tool is not enabled for your department.';
  end if;
  if p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid search and page.';
  end if;

  if loans_enabled and campus is not null then
    select jsonb_build_object('issued',count(*),'overdue',count(*) filter(where l.due_on<school_today))
      into loan_counts
    from public.academyos_custom_department_records r
    join public.academyos_custom_department_loans l on l.item_id=r.id and l.returned_at is null
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus;
  end if;

  if calendar_enabled and campus is not null then
    select count(*) into today_bookings from public.academyos_custom_department_bookings b
      where b.workspace_id=p_workspace and b.department_id=department and b.campus_id=campus
        and b.school_date=school_today and b.cancelled_at is null;
  end if;

  if (scope->'tools') ? 'tickets' then
    select jsonb_build_object('openTickets',count(*),
      'urgentTickets',count(*) filter(where r.ticket_priority='urgent')) into ticket_counts
    from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus
      and r.tool='tickets' and r.status in ('open','in_progress');
  end if;

  if (scope->'tools') ? 'compliance' then
    select jsonb_build_object('complianceOverdue',count(*) filter(where r.due_on<school_today),
      'complianceDueSoon',count(*) filter(where r.due_on between school_today and school_today+30))
      into compliance_counts
    from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus
      and r.tool='compliance' and r.due_on<=school_today+30;
  end if;

  if (scope->'tools') ? 'roster' then
    with groups as materialized (
      select id from public.academyos_custom_department_records
      where workspace_id=p_workspace and department_id=department and campus_id=campus and tool='roster'
    ), memberships as materialized (
      select m.group_id,m.student_id from groups g
      join public.academyos_custom_department_group_members m on m.group_id=g.id
    ), students as (
      select ids.student_id
      from (select distinct student_id from memberships) ids
      join public.academyos_workspaces w on w.id=p_workspace
      where (w.configuration->'students') @> jsonb_build_array(jsonb_build_object('id',ids.student_id))
        and public.academyos_certificate_campus(w.configuration,ids.student_id)->>'id'=campus
    ), sizes as (
      select group_id,count(*) as members from memberships join students using(student_id) group by group_id
    )
    select jsonb_build_object('groups',(select count(*) from groups),'rosterMembers',(select count(*) from students)),
      coalesce((select jsonb_object_agg(group_id,members) from sizes where tool_key='roster'),'{}')
    into roster_counts,group_sizes;
  end if;

  if tool_key='pipeline' then
    select coalesce(jsonb_agg(jsonb_build_object('id',s.value->>'id','name',s.value->>'name',
      'count',coalesce(c.case_count,0)) order by s.position),'[]') into stage_counts
    from jsonb_array_elements(scope->'pipelineStages') with ordinality s(value,position)
    left join (
      select r.status,count(*) as case_count
      from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool='pipeline'
      group by r.status
    ) c on c.status=s.value->>'id';
  end if;

  if tool_key='roster' then
    with page as (
      select r.id,r.title,r.notes,r.revision
      from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool='roster'
        and (p_query='' or strpos(lower(r.title),lower(p_query))>0)
      order by lower(r.title),r.id limit 25 offset p_page*24
    ), ranked as (
      select page.*,row_number() over(order by lower(title),id) as position from page
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',g.id,'title',g.title,'notes',g.notes,'revision',g.revision,'reference','','status','active','dueOn',null,
      'roster',jsonb_build_object('members',coalesce((group_sizes->>(g.id::text))::bigint,0))
    ) order by g.position) filter(where g.position<=24),'[]'),count(*)>24
    into record_list,has_more from ranked g;
  elsif tool_key='compliance' then
    with page as (
      select r.id,r.title,r.reference,r.notes,r.status,r.due_on,r.revision
      from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool='compliance'
        and (p_query='' or strpos(lower(r.title),lower(p_query))>0 or strpos(lower(r.reference),lower(p_query))>0)
      order by r.due_on nulls last,r.id limit 25 offset p_page*24
    ), ranked as (
      select page.*,row_number() over(order by due_on nulls last,id) as position from page
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'title',p.title,'reference',p.reference,'notes',p.notes,'status',p.status,'dueOn',p.due_on,
      'revision',p.revision,'compliance',jsonb_build_object('timing',case
        when p.due_on is null then 'completed' when p.due_on<school_today then 'overdue'
        when p.due_on<=school_today+30 then 'due_soon' else 'scheduled' end,
        'latest',(
          select public.academyos_custom_compliance_event_json(e)
          from public.academyos_custom_department_compliance_events e where e.record_id=p.id
          order by e.record_revision desc limit 1
        )
      )
    ) order by p.position) filter(where p.position<=24),'[]'),count(*)>24
    into record_list,has_more from ranked p;
  elsif tool_key='tickets' then
    select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name) order by lower(a.name),a.id),'[]')
      into ticket_assignees
    from public.academyos_custom_department_ticket_assignees(p_workspace,department,campus) a;
    with page as (
      select r.id,r.title,r.reference,r.notes,r.status,r.due_on as "dueOn",r.revision,r.updated_at,
        case when r.status='resolved' then 0
          when r.ticket_priority='urgent' then 4 when r.ticket_priority='high' then 3
          when r.ticket_priority='normal' then 2 else 1 end as sort_priority,
        r.ticket_priority,r.ticket_assignee_id,r.ticket_resolution
      from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool='tickets'
        and (p_query='' or strpos(lower(r.title),lower(p_query))>0 or strpos(lower(r.notes),lower(p_query))>0)
      order by sort_priority desc,r.updated_at desc,r.id limit 25 offset p_page*24
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'title',b.title,'reference',b.reference,'notes',b.notes,'status',b.status,'dueOn',b."dueOn",
      'revision',b.revision,'ticket',jsonb_build_object(
        'priority',b.ticket_priority,'assigneeId',b.ticket_assignee_id,'assigneeName',(
          select a->>'name' from jsonb_array_elements(ticket_assignees) a where a->>'id'=b.ticket_assignee_id limit 1
        ),'resolution',b.ticket_resolution
      )
    ) order by b.sort_priority desc,b.updated_at desc,b.id) filter(where b.position<=24),'[]'),count(*)>24
    into record_list,has_more from (
      select page.*,row_number() over(order by sort_priority desc,updated_at desc,id) as position from page
    ) b;
  elsif tool_key='bookings' then
    select coalesce(jsonb_agg(jsonb_build_object('id',r->>'id','name',r->>'name','campusId',campus)
      order by lower(r->>'name'),r->>'id'),'[]') into resources
    from jsonb_array_elements(scope->'bookingResources') r where r->>'campusId'=campus;
    with page as (
      select b.id,b.school_date,b.starts_at,
        jsonb_build_object('id',b.id,'title',b.title,'date',b.school_date,
          'resourceName',coalesce(r.value->>'name',b.resource_name),
          'startsAt',to_char(b.starts_at,'HH24:MI'),'endsAt',to_char(b.ends_at,'HH24:MI'),
          'canCancel',b.school_date+b.ends_at>local_now) as value
      from public.academyos_custom_department_bookings b
      left join lateral (
        select r as value from jsonb_array_elements(resources) r where r->>'id'=b.resource_id::text limit 1
      ) r on true
      where b.workspace_id=p_workspace and b.department_id=department and b.campus_id=campus
        and b.school_date>=school_today and b.cancelled_at is null
        and (p_query='' or strpos(lower(b.title),lower(p_query))>0
          or strpos(lower(coalesce(r.value->>'name',b.resource_name)),lower(p_query))>0)
      order by b.school_date,b.starts_at,b.id limit 25 offset p_page*24
    ), ranked as (
      select page.*,row_number() over(order by school_date,starts_at,id) as position from page
    )
    select coalesce(jsonb_agg(value order by position) filter(where position<=24),'[]'),count(*)>24
      into bookings,has_more from ranked;
    record_list:='[]';
  elsif tool_key='loans' then
    with page as (
      select l.id,l.item_title as title,l.due_on as "dueOn",l.issued_at,
        case when l.returned_at is null then 'issued' else 'returned' end as status,
        case when l.returned_at is null then l.due_on end as open_due,
        jsonb_build_object(
          'recipientType',l.recipient_type,'recipient',l.recipient,'quantity',l.quantity,
          'overdue',l.returned_at is null and l.due_on<school_today,'returnedOn',(l.returned_at at time zone (scope->>'timezone'))::date
        ) as loan
      from public.academyos_custom_department_records r
      join public.academyos_custom_department_loans l on l.item_id=r.id
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus
        and (p_query='' or strpos(lower(l.item_title),lower(p_query))>0 or strpos(lower(l.recipient),lower(p_query))>0)
      order by open_due asc nulls last,l.issued_at desc,l.id limit 25 offset p_page*24
    ), ranked as (
      select page.*,row_number() over(order by open_due asc nulls last,issued_at desc,id) as position from page
    )
    select coalesce(jsonb_agg(to_jsonb(ranked)-'position'-'open_due'-'issued_at'
      order by position) filter(where position<=24),'[]'),count(*)>24
      into record_list,has_more from ranked;
  else
    with page as (
      select r.id,r.title,r.reference,r.notes,r.status,r.due_on as "dueOn",r.revision,r.updated_at,
        coalesce(r.status='active' and r.quantity<r.minimum_stock,false) as low_stock,
        case when r.tool='inventory' then jsonb_build_object(
          'quantity',r.quantity,'minimum',r.minimum_stock,'condition',r.stock_condition,
          'low',r.status='active' and r.quantity<r.minimum_stock
        ) end as stock
      from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool=tool_key
        and (p_query='' or strpos(lower(r.title),lower(p_query))>0 or strpos(lower(r.reference),lower(p_query))>0)
      order by low_stock desc,r.updated_at desc,r.id limit 25 offset p_page*24
    ), ranked as (
      select page.*,row_number() over(order by low_stock desc,updated_at desc,id) as position from page
    )
    select coalesce(jsonb_agg(to_jsonb(ranked)-'position'-'updated_at'-'low_stock'-'stock'||
      case when stock is null then '{}'::jsonb else jsonb_build_object('stock',stock) end order by position) filter(where position<=24),'[]'),count(*)>24
    into record_list,has_more from ranked;
  end if;

  select jsonb_build_object(
    'active',count(*) filter(where r.tool='register' and r.status='active' and (scope->'tools') ? 'register'),
    'open',count(*) filter(where r.tool='requests' and r.status in ('new','in_progress','pending_approval') and (scope->'tools') ? 'requests'),
    'lowStock',count(*) filter(where r.tool='inventory' and r.status='active' and r.quantity<r.minimum_stock
      and (scope->'tools') ? 'inventory')
  ) into counts from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus;

  return (scope-'departmentId'-'timezone'-'bookingResources'-'pipelineStages')||jsonb_build_object('campusId',campus,'tool',tool_key,
    'records',record_list,'hasMore',has_more,'counts',counts||loan_counts||ticket_counts||compliance_counts||roster_counts||jsonb_build_object('bookingsToday',today_bookings))
    ||case when tool_key='bookings' then jsonb_build_object(
      'calendar',jsonb_build_object('resources',resources,'bookings',bookings)) else '{}'::jsonb end
    ||case when tool_key='pipeline' then jsonb_build_object('pipelineStages',stage_counts) else '{}'::jsonb end
    ||case when tool_key='tickets' then jsonb_build_object('ticketAssignees',ticket_assignees) else '{}'::jsonb end;
end;
$$;

create function public.academyos_custom_department_roster_scope(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text
) returns text language plpgsql security invoker set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
begin
  if not ((scope->'tools') ? 'roster')
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Roster and Groups must be enabled at a campus assigned to you.';
  end if;
  return scope->>'departmentId';
end;
$$;
revoke all on function public.academyos_custom_department_roster_scope(uuid,integer,uuid,text,text)
  from public,anon,authenticated,service_role;

create function public.academyos_read_custom_department_group(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
  p_view text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  department text:=public.academyos_custom_department_roster_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  group_record public.academyos_custom_department_records;
  config jsonb;
  result jsonb;
begin
  if p_view is null or p_view not in ('members','available') or p_query is null or length(p_query)>100
    or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid roster view, search and page.';
  end if;

  select * into group_record from public.academyos_custom_department_records
  where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool='roster'
  for share;
  if not found then
    raise exception using errcode='42501',message='Choose a group in your department at an assigned campus.';
  end if;
  select configuration into config from public.academyos_workspaces where id=p_workspace;

  with page as (
    select s->>'id' as id,s->>'name' as name,coalesce(s->>'admissionNo','') as reference
    from jsonb_array_elements(config->'students') s
    where (p_query='' or strpos(lower(s->>'name'),lower(p_query))>0
      or strpos(lower(s->>'admissionNo'),lower(p_query))>0)
      and (p_view='members')=exists(
        select 1 from public.academyos_custom_department_group_members m
        where m.group_id=group_record.id and m.student_id=s->>'id'
      )
      and public.academyos_certificate_campus(config,s->>'id')->>'id'=p_campus
    order by lower(s->>'name'),s->>'id' limit 25 offset p_page*24
  ), ranked as (
    select page.*,row_number() over(order by lower(name),id) as position from page
  )
  select jsonb_build_object('revision',group_record.revision,'students',
    coalesce(jsonb_agg(to_jsonb(ranked)-'position' order by position) filter(where position<=24),'[]'),
    'hasMore',count(*)>24) into result from ranked;
  return result;
end;
$$;

create function public.academyos_change_custom_department_group(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
  p_action text,p_expected integer,p_title text,p_notes text,p_student text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  department text:=public.academyos_custom_department_roster_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  group_record public.academyos_custom_department_records;
  config jsonb;
  is_member boolean;
  title_clean text:=btrim(p_title, E' \t\n\r');
begin
  if p_id is null or p_action is null or p_action not in ('create_group','add_group_student','remove_group_student') then
    raise exception using errcode='22023',message='Choose a valid group action.';
  end if;

  if p_action='create_group' then
    if title_clean is null or length(title_clean) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
      or p_notes is null or length(p_notes)>1200
      or translate(p_notes,E'\t\n\r','') ~ '[[:cntrl:]]' then
      raise exception using errcode='22023',message='Check the group name and description.';
    end if;
    insert into public.academyos_custom_department_records(
      id,workspace_id,department_id,campus_id,tool,title,notes,status,updated_by
    ) values(p_id,p_workspace,department,p_campus,'roster',title_clean,p_notes,'active',p_actor)
    on conflict do nothing;
    if found or exists(
      select 1 from public.academyos_custom_department_records r
      where r.id=p_id and r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus
        and r.tool='roster' and r.title=title_clean and r.notes=p_notes
    ) then return; end if;
    if exists(
      select 1 from public.academyos_custom_department_records r
      where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus
        and r.tool='roster' and lower(r.title)=lower(title_clean)
    ) then
      raise exception using errcode='23505',message='A group with that name already exists at this campus.';
    end if;
    raise exception using errcode='40001',message='The group could not be created. Refresh and try again.';
  end if;

  if p_student is null or length(p_student) not between 1 and 64 or p_student<>btrim(p_student)
    or p_student ~ '[[:cntrl:]]' or p_expected is null or p_expected<1 then
    raise exception using errcode='22023',message='Choose a student and current group.';
  end if;

  select * into group_record from public.academyos_custom_department_records
  where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool='roster'
  for update;
  if not found then
    raise exception using errcode='42501',message='Choose a group in your department at an assigned campus.';
  end if;

  if p_action='add_group_student' then
    select configuration into config from public.academyos_workspaces where id=p_workspace;
    if not coalesce((config->'students') @> jsonb_build_array(jsonb_build_object('id',p_student))
      and public.academyos_certificate_campus(config,p_student)->>'id'=p_campus,false) then
      raise exception using errcode='22023',message='Choose a student enrolled at this campus.';
    end if;
  end if;

  is_member:=exists(select 1 from public.academyos_custom_department_group_members
    where group_id=group_record.id and student_id=p_student);
  if is_member=(p_action='add_group_student') then return; end if;
  if group_record.revision<>p_expected then
    raise exception using errcode='40001',message='The roster changed. Refresh and try again.';
  end if;

  if p_action='add_group_student' then
    insert into public.academyos_custom_department_group_members(group_id,student_id,added_by)
    values(group_record.id,p_student,p_actor);
  else
    delete from public.academyos_custom_department_group_members where group_id=group_record.id and student_id=p_student;
  end if;
  update public.academyos_custom_department_records
    set revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp() where id=group_record.id;
end;
$$;

revoke all on function public.academyos_read_custom_department_group(uuid,integer,uuid,text,text,uuid,text,text,integer),
  public.academyos_change_custom_department_group(uuid,integer,uuid,text,text,uuid,text,integer,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_custom_department_group(uuid,integer,uuid,text,text,uuid,text,text,integer),
  public.academyos_change_custom_department_group(uuid,integer,uuid,text,text,uuid,text,integer,text,text,text)
  to service_role;

notify pgrst,'reload schema';
commit;
