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

create table public.academyos_custom_department_compliance_events (
  id uuid primary key,
  record_id uuid not null references public.academyos_custom_department_records(id) on delete cascade,
  record_revision integer not null check (record_revision>1),
  recorded_on date not null check (recorded_on between date '1900-01-01' and date '2100-12-31'),
  previous_due_on date,
  next_due_on date,
  result text check (result in ('passed','needs_follow_up','failed')),
  notes text not null check (length(notes)<=1200),
  actor_id uuid not null,
  actor_name text not null,
  unique (record_id,record_revision)
);
alter table public.academyos_custom_department_compliance_events enable row level security;
revoke all on public.academyos_custom_department_compliance_events from public,anon,authenticated,service_role;

create index academyos_custom_department_compliance_due on public.academyos_custom_department_records
  (workspace_id,department_id,campus_id,due_on,id) where tool='compliance';

create function public.academyos_custom_compliance_event_json(event public.academyos_custom_department_compliance_events)
returns jsonb language sql immutable strict set search_path=''
as $$
  select jsonb_build_object('id',event.id,'recordedOn',event.recorded_on,'previousDueOn',event.previous_due_on,
    'nextDueOn',event.next_due_on,'result',event.result,'notes',event.notes,'recordedBy',event.actor_name);
$$;
revoke all on function public.academyos_custom_compliance_event_json(public.academyos_custom_department_compliance_events)
  from public,anon,authenticated,service_role;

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
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests','inventory','bookings','pipeline','tickets','compliance'];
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
    when (scope->'tools') ? 'tickets' then 'tickets' else 'compliance' end);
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
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory','loans','bookings','pipeline','approvals','tickets','compliance')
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

  if tool_key='compliance' then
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
    'records',record_list,'hasMore',has_more,'counts',counts||loan_counts||ticket_counts||compliance_counts||jsonb_build_object('bookingsToday',today_bookings))
    ||case when tool_key='bookings' then jsonb_build_object(
      'calendar',jsonb_build_object('resources',resources,'bookings',bookings)) else '{}'::jsonb end
    ||case when tool_key='pipeline' then jsonb_build_object('pipelineStages',stage_counts) else '{}'::jsonb end
    ||case when tool_key='tickets' then jsonb_build_object('ticketAssignees',ticket_assignees) else '{}'::jsonb end;
end;
$$;

create function public.academyos_save_custom_department_compliance(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,p_expected integer,
  p_kind text,p_title text,p_reference text,p_notes text,p_due_on date,p_event_id uuid,p_recorded_on date,p_result text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  school_today date:=(scope->>'today')::date;
  title_clean text:=btrim(p_title);
  reference_clean text:=btrim(p_reference);
  notes_clean text:=btrim(p_notes,E' \t\n\r');
  item public.academyos_custom_department_records;
  latest public.academyos_custom_department_compliance_events;
  actor_name text;
begin
  if not ((scope->'tools') ? 'compliance')
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose an enabled Compliance Tracker at a campus assigned to you.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_kind is null or p_kind not in ('expiry','inspection')
    or notes_clean is null or length(notes_clean)>1200 or translate(notes_clean,E'\t\r\n','') ~ '[[:cntrl:]]'
    or (p_due_on is not null and p_due_on not between date '1900-01-01' and date '2100-12-31') then
    raise exception using errcode='22023',message='Check the compliance item, dates and notes.';
  end if;

  if p_event_id is null and (
    title_clean is null or length(title_clean) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
    or reference_clean is null or length(reference_clean)>80 or p_reference ~ '[[:cntrl:]]'
    or ((p_expected=0 or p_kind='expiry') and p_due_on is null)
  ) then
    raise exception using errcode='22023',message='Enter a title and a valid due date.';
  end if;

  -- Insert first so concurrent retries of the same creation can find the committed record.
  if p_expected=0 and p_event_id is null then
    insert into public.academyos_custom_department_records (
      id,workspace_id,department_id,campus_id,tool,title,reference,notes,status,due_on,updated_by
    ) values(p_id,p_workspace,department,p_campus,'compliance',title_clean,reference_clean,notes_clean,p_kind,p_due_on,p_actor)
    on conflict(id) do nothing;
    if found then return; end if;
  end if;

  select * into item from public.academyos_custom_department_records
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool='compliance'
    for update;
  if item.id is null or item.status<>p_kind then
    raise exception using errcode='40001',message='This compliance item changed or is unavailable at this campus.';
  end if;

  if p_event_id is null then
    if item.revision=p_expected+1 and item.updated_by=p_actor and item.title=title_clean
      and item.reference=reference_clean and item.notes=notes_clean and item.due_on is not distinct from p_due_on then
      return;
    end if;
    if item.revision<>p_expected then
      raise exception using errcode='40001',message='This compliance item changed. Refresh and try again.';
    end if;
    if item.due_on is distinct from p_due_on and (p_due_on is null or exists(
      select 1 from public.academyos_custom_department_compliance_events e where e.record_id=item.id
    )) then
      raise exception using errcode='22023',message='Record a renewal or inspection result to update the next due date.';
    end if;
    update public.academyos_custom_department_records set title=title_clean,reference=reference_clean,
      notes=notes_clean,due_on=p_due_on,updated_by=p_actor,updated_at=clock_timestamp(),revision=revision+1 where id=item.id;
    return;
  end if;

  if exists(
    select 1 from public.academyos_custom_department_compliance_events e
    where e.id=p_event_id and e.record_id=item.id and e.actor_id=p_actor
      and e.recorded_on=p_recorded_on and e.next_due_on is not distinct from p_due_on
      and e.result is not distinct from p_result and e.notes=notes_clean
  ) then return; end if;
  if item.revision<>p_expected then
    raise exception using errcode='40001',message='This compliance item changed. Refresh and try again.';
  end if;

  select * into latest from public.academyos_custom_department_compliance_events
    where record_id=item.id order by record_revision desc limit 1;
  if p_recorded_on is null or p_recorded_on not between date '1900-01-01' and school_today
    or (latest.id is not null and p_recorded_on<latest.recorded_on)
    or (p_due_on is not null and p_due_on<p_recorded_on) then
    raise exception using errcode='22023',message='Choose an activity date from today or earlier and a due date on or after it.';
  end if;
  if p_kind='expiry' and (p_result is not null or p_due_on is null or p_due_on<=item.due_on or p_due_on<=p_recorded_on) then
    raise exception using errcode='22023',message='The new expiry date must be later than the previous expiry and the renewal date.';
  end if;
  if p_kind='inspection' and (p_result is null or p_result not in ('passed','needs_follow_up','failed')
    or (p_result<>'passed' and p_due_on is null) or (p_result='passed' and p_due_on=p_recorded_on)) then
    raise exception using errcode='22023',message='Choose a result. A failed inspection or one needing follow-up requires a due date.';
  end if;

  select coalesce(nullif(btrim(m->>'name'),''),'Staff member') into actor_name
    from public.academyos_workspaces w cross join lateral jsonb_array_elements(w.configuration->'members') m
    where w.id=p_workspace and m->>'id'=p_member;
  insert into public.academyos_custom_department_compliance_events (
    id,record_id,record_revision,recorded_on,previous_due_on,next_due_on,result,notes,actor_id,actor_name
  ) values(p_event_id,item.id,item.revision+1,p_recorded_on,item.due_on,p_due_on,p_result,notes_clean,p_actor,actor_name)
  on conflict(id) do nothing;
  if not found then
    raise exception using errcode='40001',message='This renewal or inspection was already recorded. Refresh and try again.';
  end if;
  update public.academyos_custom_department_records set due_on=p_due_on,
    updated_by=p_actor,updated_at=clock_timestamp(),revision=revision+1 where id=item.id;
end;
$$;

create function public.academyos_read_custom_department_compliance_history(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  result jsonb;
begin
  if not ((scope->'tools') ? 'compliance')
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus)
    or not exists(select 1 from public.academyos_custom_department_records r
      where r.id=p_id and r.workspace_id=p_workspace and r.department_id=scope->>'departmentId'
        and r.campus_id=p_campus and r.tool='compliance') then
    raise exception using errcode='42501',message='Choose a compliance item at a campus assigned to you.';
  end if;
  if p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid history page.';
  end if;
  with page as (
    select e.record_revision,public.academyos_custom_compliance_event_json(e) as event
    from public.academyos_custom_department_compliance_events e
    where e.record_id=p_id order by e.record_revision desc limit 25 offset p_page*24
  ), ranked as (
    select page.*,row_number() over(order by record_revision desc) as position from page
  )
  select jsonb_build_object('events',coalesce(jsonb_agg(event order by position) filter(where position<=24),'[]'),
    'hasMore',count(*)>24) into result from ranked;
  return result;
end;
$$;

revoke all on function public.academyos_save_custom_department_compliance(
  uuid,integer,uuid,text,text,uuid,integer,text,text,text,text,date,uuid,date,text
), public.academyos_read_custom_department_compliance_history(uuid,integer,uuid,text,text,uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_save_custom_department_compliance(
  uuid,integer,uuid,text,text,uuid,integer,text,text,text,text,date,uuid,date,text
), public.academyos_read_custom_department_compliance_history(uuid,integer,uuid,text,text,uuid,integer)
  to service_role;

notify pgrst,'reload schema';
commit;
