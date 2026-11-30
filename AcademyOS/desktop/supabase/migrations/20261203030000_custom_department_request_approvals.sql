begin;

alter table public.academyos_custom_department_records
  drop constraint custom_department_record_fields,
  add constraint custom_department_record_fields check (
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
  );

-- Approval requests remain visible in the regular tracker, with the audit fields kept separately.
create table public.academyos_custom_department_request_approvals (
  request_id uuid primary key references public.academyos_custom_department_records(id) on delete cascade,
  submitted_by uuid not null,
  submitted_name text not null,
  submitted_at timestamptz not null,
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  comment text,
  check (
    (decided_at is null and decided_by is null and decided_name is null and comment is null)
    or (decided_at is not null and decided_by is not null and decided_by<>submitted_by
      and decided_name is not null and comment is not null and length(btrim(comment, E' \t\n\r')) between 1 and 600)
  )
);
alter table public.academyos_custom_department_request_approvals enable row level security;
revoke all on public.academyos_custom_department_request_approvals from public,anon,authenticated,service_role;

create index academyos_custom_department_request_approvals_inbox
  on public.academyos_custom_department_records(workspace_id,department_id,campus_id,updated_at desc,id)
  where tool='requests' and status in ('pending_approval','approved','declined');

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
    when (scope->'tools') ? 'bookings' then 'bookings' else 'pipeline' end);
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
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory','loans','bookings','pipeline','approvals')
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

  if tool_key='bookings' then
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
    'records',record_list,'hasMore',has_more,'counts',counts||loan_counts||jsonb_build_object('bookingsToday',today_bookings))
    ||case when tool_key='bookings' then jsonb_build_object(
      'calendar',jsonb_build_object('resources',resources,'bookings',bookings)) else '{}'::jsonb end
    ||case when tool_key='pipeline' then jsonb_build_object('pipelineStages',stage_counts) else '{}'::jsonb end;
end;
$$;

create or replace function public.academyos_save_custom_department_record(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,
  p_id uuid,p_expected integer,p_title text,p_reference text,p_notes text,p_status text,p_due_on date,
  p_quantity integer,p_minimum_stock integer,p_condition text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  current_record public.academyos_custom_department_records;
begin
  if not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if p_tool is null or p_tool not in ('register','requests','inventory') or not ((scope->'tools') ? p_tool) then
    raise exception using errcode='42501',message='This tool is not enabled for your department.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_title is null or length(btrim(p_title)) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
    or p_reference is null or length(p_reference)>80 or p_reference ~ '[[:cntrl:]]'
    or p_notes is null or length(p_notes)>1200 or p_status is null
    or (p_tool='register' and (p_status not in ('active','archived') or p_due_on is not null))
    or (p_tool='requests' and p_status not in ('new','in_progress','resolved','cancelled'))
    or (p_tool='inventory' and (p_status not in ('active','archived') or p_due_on is not null))
    or (p_due_on is not null and p_due_on not between date '1900-01-01' and date '2100-12-31') then
    raise exception using errcode='22023',message='Check the record title, status and due date.';
  end if;

  if (p_tool='inventory' and (
      p_quantity is null or p_quantity<0 or p_minimum_stock is null or p_minimum_stock<0 or
      p_condition is null or p_condition not in ('good','fair','damaged')
    )) or (p_tool<>'inventory' and (p_quantity is not null or p_minimum_stock is not null or p_condition is not null)) then
    raise exception using errcode='22023',message='Enter whole, non-negative quantities and choose a condition.';
  end if;

  select * into current_record from public.academyos_custom_department_records
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool=p_tool for update;
  if p_tool='requests' and current_record.status in ('pending_approval','approved','declined') then
    raise exception using errcode='42501',message='Requests submitted for approval cannot be edited from the tracker.';
  end if;
  if found and current_record.revision=p_expected+1 and current_record.updated_by=p_actor
    and current_record.title=btrim(p_title) and current_record.reference=btrim(p_reference) and current_record.notes=p_notes
    and current_record.status=p_status and current_record.due_on is not distinct from p_due_on
    and current_record.quantity is not distinct from p_quantity
    and current_record.minimum_stock is not distinct from p_minimum_stock
    and current_record.stock_condition is not distinct from p_condition then return; end if;
  if (current_record.id is null and p_expected<>0) or (current_record.id is not null and current_record.revision<>p_expected) then
    raise exception using errcode='40001',message='This record changed. Refresh and try again.';
  end if;

  if p_expected=0 then
    insert into public.academyos_custom_department_records(
      id,workspace_id,department_id,campus_id,tool,title,reference,notes,status,due_on,updated_by,
      quantity,minimum_stock,stock_condition
    ) values(p_id,p_workspace,department,p_campus,p_tool,btrim(p_title),btrim(p_reference),p_notes,p_status,p_due_on,p_actor,
      p_quantity,p_minimum_stock,p_condition)
    on conflict(id) do nothing;
    if not found then raise exception using errcode='40001',message='This record changed. Refresh and try again.'; end if;
  else
    update public.academyos_custom_department_records set title=btrim(p_title),reference=btrim(p_reference),
      notes=p_notes,status=p_status,due_on=p_due_on,quantity=p_quantity,minimum_stock=p_minimum_stock,
      stock_condition=p_condition,revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool=p_tool;
  end if;
end;
$$;

create function public.academyos_custom_department_request_approval_scope(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text
) returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  school public.academyos_workspaces;
  approver_ids jsonb;
  actor_name text;
  can_submit boolean;
  can_review boolean;
  zone text;
begin
  if not ((scope->'tools') ?& array['requests','approvals'])
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose an enabled Request Approvals tool at a campus assigned to you.';
  end if;

  -- The department scope holds the workspace and current invitation locks for this transaction.
  select * into school from public.academyos_workspaces where id=p_workspace;
  select d->'requestApproverIds' into approver_ids
    from jsonb_array_elements(school.configuration->'departments') d where d->>'id'=department;
  select coalesce(nullif(btrim(m->>'name'),''),'Staff member') into actor_name
    from jsonb_array_elements(school.configuration->'members') m where m->>'id'=p_member;
  select coalesce(bool_or(i.user_id<>p_actor),false),
    coalesce(bool_or(i.user_id=p_actor and i.member_id=p_member),false)
    into can_submit,can_review
    from jsonb_array_elements(school.configuration->'members') m
    join public.academyos_invitations i on i.workspace_id=p_workspace and i.member_id=m->>'id'
      and i.email=lower(m->>'email') and i.status='accepted' and i.user_id<>school.owner_id
    where m->>'status'='Active' and m->>'role'<>'School Admin' and m->>'departmentId'=department
      and approver_ids ? (m->>'id')
      and p_campus in (select public.academyos_approval_campuses(school.configuration,m->>'id'));
  zone:=coalesce((select name from pg_timezone_names where name=school.configuration->'school'->>'timezone'),'Asia/Kolkata');

  return jsonb_build_object('departmentId',department,'actorName',actor_name,'timezone',zone,
    'canSubmit',can_submit,'canReview',can_review);
end;
$$;

create function public.academyos_read_custom_department_request_approvals(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tab text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_request_approval_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  department text:=scope->>'departmentId';
  can_review boolean:=(scope->>'canReview')::boolean;
  result jsonb;
begin
  if p_tab is null or p_tab not in ('pending','history') or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid approvals tab and page.';
  end if;

  with scoped as materialized (
    select r.id,r.title,r.notes,r.status,r.updated_at
    from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus
      and r.tool='requests' and r.status in ('pending_approval','approved','declined')
  ), page as (
    select s.*,a.submitted_by,a.submitted_name,a.submitted_at,a.decided_name,a.decided_at,a.comment
    from scoped s join public.academyos_custom_department_request_approvals a on a.request_id=s.id
    where (s.status='pending_approval')=(p_tab='pending')
    order by s.updated_at desc,s.id limit 25 offset p_page*24
  ), numbered as (
    select page.*,row_number() over (order by updated_at desc,id) as position from page
  )
  select jsonb_build_object(
    'pendingCount',(select count(*) from scoped where status='pending_approval'),
    'historyCount',(select count(*) from scoped where status in ('approved','declined')),
    'hasMore',count(*)>24,
    'rows',coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'title',title,'details',notes,'requestedBy',submitted_name,'submittedAt',submitted_at,
      'status',case when status='pending_approval' then 'pending' else status end,
      'decisionBy',decided_name,'decidedAt',decided_at,'comment',comment,
      'canDecide',can_review and status='pending_approval' and submitted_by<>p_actor
    ) order by position) filter(where position<=24),'[]')
  ) into result from numbered;

  return (scope-'departmentId'-'actorName')||result;
end;
$$;

create function public.academyos_change_custom_department_request_approval(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_action text,p_id uuid,
  p_title text,p_details text,p_decision text,p_comment text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_request_approval_scope(p_workspace,p_revision,p_actor,p_member,p_campus);
  department text:=scope->>'departmentId';
  actor_name text:=scope->>'actorName';
  happened_at timestamptz:=clock_timestamp();
  details text:=coalesce(p_details,'');
  decision_comment text:=btrim(p_comment,E' \t\n\r');
  request public.academyos_custom_department_records;
  approval public.academyos_custom_department_request_approvals;
begin
  if p_id is null or p_action is null or p_action not in ('submit','decide') then
    raise exception using errcode='22023',message='Choose a valid approval action.';
  end if;

  if p_action='submit' then
    if p_title is null or length(btrim(p_title)) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
      or length(details)>1200 or translate(details,E'\t\n\r','') ~ '[[:cntrl:]]' then
      raise exception using errcode='22023',message='Enter a valid request title and details.';
    end if;
    if (scope->>'canSubmit')::boolean then
      insert into public.academyos_custom_department_records(
        id,workspace_id,department_id,campus_id,tool,title,notes,status,updated_by,updated_at
      ) values(
        p_id,p_workspace,department,p_campus,'requests',btrim(p_title),details,'pending_approval',p_actor,happened_at
      ) on conflict(id) do nothing;
      if found then
        insert into public.academyos_custom_department_request_approvals(request_id,submitted_by,submitted_name,submitted_at)
          values(p_id,p_actor,actor_name,happened_at);
        return;
      end if;
    end if;
    if exists(
      select 1 from public.academyos_custom_department_records r
      join public.academyos_custom_department_request_approvals a on a.request_id=r.id
      where r.id=p_id and r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus
        and r.tool='requests' and r.title=btrim(p_title) and r.notes=details and a.submitted_by=p_actor
    ) then return; end if;
    if not ((scope->>'canSubmit')::boolean) then
      raise exception using errcode='42501',message='Another eligible approver must be assigned to this campus before you can submit a request.';
    end if;
    raise exception using errcode='40001',message='This request changed or is unavailable at this campus. Refresh and try again.';
  end if;

  if not ((scope->>'canReview')::boolean) then
    raise exception using errcode='42501',message='An active approver assignment for this campus is required.';
  end if;
  if p_decision is null or p_decision not in ('approved','declined') or decision_comment is null
    or length(decision_comment) not between 1 and 600 or translate(decision_comment,E'\t\n\r','') ~ '[[:cntrl:]]' then
    raise exception using errcode='22023',message='Choose a decision and enter a comment of up to 600 characters.';
  end if;

  -- Lock the tracker record before deciding so competing reviewers cannot overwrite the outcome.
  select r.* into request from public.academyos_custom_department_records r
    where r.id=p_id and r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus
      and r.tool='requests' and r.status in ('pending_approval','approved','declined') for update;
  if not found then
    raise exception using errcode='40001',message='This request changed or is unavailable at this campus. Refresh and try again.';
  end if;
  select * into approval from public.academyos_custom_department_request_approvals where request_id=p_id;
  if not found then
    raise exception using errcode='40001',message='This request changed or is unavailable at this campus. Refresh and try again.';
  end if;
  if approval.submitted_by=p_actor then
    raise exception using errcode='42501',message='Another approver must review your request.';
  end if;
  if request.status<>'pending_approval' or approval.decided_at is not null then
    if request.status=p_decision and approval.decided_by=p_actor and approval.comment=decision_comment then return; end if;
    raise exception using errcode='40001',message='This request already has a decision. Refresh to see it.';
  end if;

  -- Use the actual time after obtaining the row lock for the tracker and decision audit.
  happened_at:=clock_timestamp();
  update public.academyos_custom_department_request_approvals
    set decided_by=p_actor,decided_name=actor_name,decided_at=happened_at,comment=decision_comment
    where request_id=p_id;
  update public.academyos_custom_department_records
    set status=p_decision,updated_by=p_actor,updated_at=happened_at,revision=revision+1 where id=p_id;
end;
$$;

revoke all on function public.academyos_custom_department_request_approval_scope(uuid,integer,uuid,text,text),
  public.academyos_read_custom_department_request_approvals(uuid,integer,uuid,text,text,text,integer),
  public.academyos_change_custom_department_request_approval(uuid,integer,uuid,text,text,text,uuid,text,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_custom_department_request_approvals(uuid,integer,uuid,text,text,text,integer),
  public.academyos_change_custom_department_request_approval(uuid,integer,uuid,text,text,text,uuid,text,text,text,text)
  to service_role;

notify pgrst,'reload schema';
commit;
