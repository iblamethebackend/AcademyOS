begin;

alter table public.academyos_custom_department_records
  drop constraint custom_department_record_fields,
  add constraint custom_department_record_fields check (
    (tool='register' and status in ('active','archived') and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='requests' and status in ('new','in_progress','resolved','cancelled')
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='inventory' and status in ('active','archived') and due_on is null
      and quantity is not null and quantity>=0 and minimum_stock is not null and minimum_stock>=0
      and stock_condition is not null and stock_condition in ('good','fair','damaged'))
    -- Pipeline cases use the stable stage ID as their status.
    or (tool='pipeline' and status ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
  );

create index academyos_custom_department_pipeline_counts on public.academyos_custom_department_records
  (workspace_id,department_id,campus_id,status) where tool='pipeline';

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
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests','inventory','bookings','pipeline'];
  if department is null then
    raise exception using errcode='42501',message='Ask School Admin to assign you to a custom department with tools enabled.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    into campuses from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member));
  if (department->'customTools') ?| array['loans','bookings'] then
    zone:=coalesce((select name from pg_timezone_names where name=school.configuration->'school'->>'timezone'),'Asia/Kolkata');
  end if;
  return jsonb_build_object('departmentId',department->>'id','department',department->>'name',
    'tools',department->'customTools','campuses',campuses,
    'bookingResources',coalesce(department->'bookingResources','[]'),
    'pipelineStages',coalesce(department->'pipelineStages','[]'),
    'timezone',zone,'today',case when zone is not null then (statement_timestamp() at time zone zone)::date end);
end;
$$;

create or replace function public.academyos_preserve_custom_department_records()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  local_now timestamp:=(statement_timestamp() at time zone coalesce(
    (select name from pg_timezone_names where name=old.configuration->'school'->>'timezone'),'Asia/Kolkata'
  ));
begin
  if exists(
    select 1 from public.academyos_custom_department_records r
    where r.workspace_id=old.id and (
      not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
        where d->>'id'=r.department_id and d->>'templateId'='custom')
      or not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'campuses','[]')) c
        where c->>'id'=r.campus_id)
    )
  ) then
    raise exception using errcode='P0001',message='A custom department or campus with records cannot be removed or change workspace type.';
  end if;
  if exists(
    select 1 from public.academyos_custom_department_records r
    join public.academyos_custom_department_loans l on l.item_id=r.id and l.returned_at is null
    where r.workspace_id=old.id and not exists(
      select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
      where d->>'id'=r.department_id and d->'customTools' ?& array['inventory','loans']
    )
  ) then
    raise exception using errcode='P0001',message='Return all issued stock before disabling Inventory or Issue and Return.';
  end if;
  if exists(
    select 1 from public.academyos_custom_department_bookings b
    where b.workspace_id=old.id and (
      not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
        where d->>'id'=b.department_id and d->>'templateId'='custom')
      or not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'campuses','[]')) c
        where c->>'id'=b.campus_id)
    )
  ) then
    raise exception using errcode='P0001',message='A custom department or campus with records cannot be removed or change workspace type.';
  end if;
  if exists(
    select 1 from public.academyos_custom_department_bookings b
    where b.workspace_id=old.id and b.cancelled_at is null and b.school_date+b.ends_at>local_now
      and not exists(
        select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
        cross join lateral jsonb_array_elements(coalesce(d->'bookingResources','[]')) r
        where d->>'id'=b.department_id and d->'customTools' ? 'bookings'
          and r->>'id'=b.resource_id::text and r->>'campusId'=b.campus_id
      )
  ) then
    raise exception using errcode='P0001',
      message='Cancel upcoming bookings before disabling the calendar or removing or moving a booked resource.';
  end if;
  if exists(
    select 1 from public.academyos_custom_department_records r
    where r.workspace_id=old.id and r.tool='pipeline' and not exists(
      select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
      cross join lateral jsonb_array_elements(coalesce(d->'pipelineStages','[]')) stage
      where d->>'id'=r.department_id and stage->>'id'=r.status
    )
  ) then
    raise exception using errcode='P0001',message='Move all cases out of a pipeline stage before removing it.';
  end if;
  return new;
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
  if tool_key not in ('register','requests','inventory','loans','bookings','pipeline') or not ((scope->'tools') ? tool_key)
    or (tool_key='loans' and not loans_enabled) then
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
    'open',count(*) filter(where r.tool='requests' and r.status in ('new','in_progress') and (scope->'tools') ? 'requests'),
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

create function public.academyos_change_custom_department_case(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
  p_stage uuid,p_expected integer,p_title text,p_reference text
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  stage_id text:=p_stage::text;
  current_case public.academyos_custom_department_records;
begin
  if not ((scope->'tools') ? 'pipeline')
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose an enabled pipeline at a campus assigned to you.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or not exists(select 1 from jsonb_array_elements(scope->'pipelineStages') s where s->>'id'=stage_id) then
    raise exception using errcode='22023',message='Choose a valid case and stage.';
  end if;

  if p_expected=0 then
    if p_title is null or length(btrim(p_title)) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
      or p_reference is null or length(p_reference)>80 or p_reference ~ '[[:cntrl:]]' then
      raise exception using errcode='22023',message='Enter a valid case title and reference.';
    end if;
    insert into public.academyos_custom_department_records(
      id,workspace_id,department_id,campus_id,tool,title,reference,status,updated_by
    ) values(p_id,p_workspace,department,p_campus,'pipeline',btrim(p_title),btrim(p_reference),stage_id,p_actor)
    on conflict(id) do nothing;
    if found then return; end if;
  end if;

  select * into current_case from public.academyos_custom_department_records
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool='pipeline'
    for update;
  if current_case.revision=p_expected+1 and current_case.updated_by=p_actor and current_case.status=stage_id
    and (p_expected>0 or (current_case.title=btrim(p_title) and current_case.reference=btrim(p_reference))) then
    return;
  end if;
  if current_case.id is null or p_expected=0 or current_case.revision<>p_expected then
    raise exception using errcode='40001',message='This case changed or is unavailable at this campus. Refresh and try again.';
  end if;
  if current_case.status=stage_id then return; end if;
  update public.academyos_custom_department_records set
    status=stage_id,revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor where id=current_case.id;
end;
$$;

revoke all on function public.academyos_change_custom_department_case(
  uuid,integer,uuid,text,text,uuid,uuid,integer,text,text
) from public,anon,authenticated,service_role;
grant execute on function public.academyos_change_custom_department_case(
  uuid,integer,uuid,text,text,uuid,uuid,integer,text,text
) to service_role;

notify pgrst,'reload schema';
commit;
