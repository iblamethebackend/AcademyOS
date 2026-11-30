begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

create table public.academyos_custom_department_bookings (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  department_id text not null,
  campus_id text not null,
  resource_id uuid not null,
  resource_name text not null check (length(btrim(resource_name)) between 1 and 80),
  title text not null check (length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
  school_date date not null check (school_date between date '1900-01-01' and date '2100-12-31'),
  starts_at time not null,
  ends_at time not null,
  booked_by uuid not null,
  booked_at timestamptz not null default clock_timestamp(),
  cancelled_by uuid,
  cancelled_at timestamptz,
  check (starts_at<ends_at and ends_at<time '24:00'),
  check ((cancelled_by is null)=(cancelled_at is null)),
  -- Half-open ranges allow one booking to start at another's end time.
  constraint custom_department_booking_no_overlap exclude using gist (
    workspace_id with =, department_id with =, campus_id with =, resource_id with =,
    tsrange(school_date+starts_at,school_date+ends_at,'[)') with &&
  ) where (cancelled_at is null)
);
create index academyos_custom_department_booking_schedule on public.academyos_custom_department_bookings
  (workspace_id,department_id,campus_id,school_date,starts_at,id) where cancelled_at is null;
create index academyos_custom_department_booking_workspaces on public.academyos_custom_department_bookings (workspace_id,department_id,campus_id);
alter table public.academyos_custom_department_bookings enable row level security;
revoke all on public.academyos_custom_department_bookings from public,anon,authenticated,service_role;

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
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests','inventory','bookings'];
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
    when (scope->'tools') ? 'inventory' then 'inventory' else 'bookings' end);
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
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory','loans','bookings') or not ((scope->'tools') ? tool_key)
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

  return (scope-'departmentId'-'timezone'-'bookingResources')||jsonb_build_object('campusId',campus,'tool',tool_key,
    'records',record_list,'hasMore',has_more,'counts',counts||loan_counts||jsonb_build_object('bookingsToday',today_bookings))
    ||case when tool_key='bookings' then jsonb_build_object(
      'calendar',jsonb_build_object('resources',resources,'bookings',bookings)) else '{}'::jsonb end;
end;
$$;

create function public.academyos_change_custom_department_booking(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_action text,p_id uuid,
  p_resource uuid,p_title text,p_date date,p_starts_at time,p_ends_at time
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  local_now timestamp:=(clock_timestamp() at time zone (scope->>'timezone'));
  resource jsonb;
  booking public.academyos_custom_department_bookings;
begin
  if not ((scope->'tools') ? 'bookings')
    or not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose an enabled calendar at a campus assigned to you.';
  end if;
  if p_id is null or p_action is null or p_action not in ('book','cancel_booking') then
    raise exception using errcode='22023',message='Choose a valid booking action.';
  end if;

  if p_action='cancel_booking' then
    select * into booking from public.academyos_custom_department_bookings b
      where b.id=p_id and b.workspace_id=p_workspace and b.department_id=department and b.campus_id=p_campus for update;
    if not found then
      raise exception using errcode='40001',message='This booking is unavailable at this campus.';
    end if;
    if booking.cancelled_at is not null then return; end if;
    if booking.school_date+booking.ends_at<=(clock_timestamp() at time zone (scope->>'timezone')) then
      raise exception using errcode='40001',message='This booking has already ended.';
    end if;
    update public.academyos_custom_department_bookings set cancelled_at=clock_timestamp(),cancelled_by=p_actor where id=p_id;
    return;
  end if;

  if exists(select 1 from public.academyos_custom_department_bookings b where b.id=p_id
    and b.workspace_id=p_workspace and b.department_id=department and b.campus_id=p_campus
    and b.booked_by=p_actor and b.resource_id=p_resource and b.title=btrim(p_title)
    and b.school_date=p_date and b.starts_at=p_starts_at and b.ends_at=p_ends_at) then return; end if;

  select r into resource from jsonb_array_elements(scope->'bookingResources') r
    where r->>'id'=p_resource::text and r->>'campusId'=p_campus;
  if resource is null then
    raise exception using errcode='40001',message='Choose a bookable resource at this campus.';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
    or p_date is null or p_date not between local_now::date and date '2100-12-31'
    or p_starts_at is null or p_ends_at is null or p_starts_at>=p_ends_at or p_ends_at>=time '24:00'
    or extract(second from p_starts_at)<>0 or extract(second from p_ends_at)<>0
    or p_date+p_starts_at<date_trunc('minute',local_now) then
    raise exception using errcode='22023',message='Choose an upcoming start and a later end time on the same day.';
  end if;
  begin
    insert into public.academyos_custom_department_bookings(
      id,workspace_id,department_id,campus_id,resource_id,resource_name,title,school_date,starts_at,ends_at,booked_by
    ) values(p_id,p_workspace,department,p_campus,p_resource,resource->>'name',btrim(p_title),p_date,p_starts_at,p_ends_at,p_actor)
    on conflict(id) do nothing;
  exception when exclusion_violation then
    raise exception using errcode='23P01',message='This resource is already booked for part of that time. Choose another slot.';
  end;
  if not found and not exists(select 1 from public.academyos_custom_department_bookings b where b.id=p_id
    and b.workspace_id=p_workspace and b.department_id=department and b.campus_id=p_campus
    and b.booked_by=p_actor and b.resource_id=p_resource and b.title=btrim(p_title)
    and b.school_date=p_date and b.starts_at=p_starts_at and b.ends_at=p_ends_at) then
    raise exception using errcode='40001',message='This booking changed. Refresh and try again.';
  end if;
end;
$$;

revoke all on function public.academyos_change_custom_department_booking(
  uuid,integer,uuid,text,text,text,uuid,uuid,text,date,time,time
) from public,anon,authenticated,service_role;
grant execute on function public.academyos_change_custom_department_booking(
  uuid,integer,uuid,text,text,text,uuid,uuid,text,date,time,time
) to service_role;

create or replace function public.academyos_custom_department_locks(p_workspace uuid,p_actor uuid)
returns jsonb language sql security definer set search_path=''
as $$
  select coalesce(jsonb_agg(department_id),'[]')
  from (
    select r.department_id from public.academyos_custom_department_records r where r.workspace_id=p_workspace
    union
    select b.department_id from public.academyos_custom_department_bookings b where b.workspace_id=p_workspace
  ) locked
  where exists(select 1 from public.academyos_workspaces w where w.id=p_workspace and w.owner_id=p_actor);
$$;

notify pgrst,'reload schema';
commit;
