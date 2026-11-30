begin;

create table public.academyos_custom_department_loans (
  id uuid primary key,
  item_id uuid not null references public.academyos_custom_department_records(id) on delete cascade,
  item_title text not null,
  recipient_type text not null check (recipient_type in ('person','class','event')),
  recipient text not null check (length(btrim(recipient)) between 1 and 120 and recipient !~ '[[:cntrl:]]'),
  quantity integer not null check (quantity>0),
  due_on date not null check (due_on between date '1900-01-01' and date '2100-12-31'),
  issued_at timestamptz not null default clock_timestamp(),
  issued_by uuid not null,
  returned_at timestamptz,
  returned_by uuid,
  check ((returned_at is null)=(returned_by is null))
);
create index academyos_custom_department_loans_item
  on public.academyos_custom_department_loans(item_id,issued_at desc);
create index academyos_custom_department_loans_open
  on public.academyos_custom_department_loans(item_id,due_on) where returned_at is null;
alter table public.academyos_custom_department_loans enable row level security;
revoke all on public.academyos_custom_department_loans from public,anon,authenticated,service_role;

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
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests','inventory'];
  if department is null then
    raise exception using errcode='42501',message='Ask School Admin to assign you to a custom department with tools enabled.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    into campuses from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member));
  if (department->'customTools') ? 'loans' then
    zone:=coalesce((select name from pg_timezone_names where name=school.configuration->'school'->>'timezone'),'Asia/Kolkata');
  end if;
  return jsonb_build_object('departmentId',department->>'id','department',department->>'name',
    'tools',department->'customTools','campuses',campuses,
    'timezone',zone,'today',case when zone is not null then (statement_timestamp() at time zone zone)::date end);
end;
$$;

create or replace function public.academyos_preserve_custom_department_records()
returns trigger language plpgsql security definer set search_path=''
as $$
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
  return new;
end;
$$;

-- Stock edits and movements hold the same item lock. Reserve enough capacity for every outstanding return.
create function public.academyos_guard_custom_department_stock()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  outstanding bigint;
begin
  select coalesce(sum(quantity),0) into outstanding
  from public.academyos_custom_department_loans where item_id=old.id and returned_at is null;
  if outstanding>0 and new.status='archived' then
    raise exception using errcode='40001',message='Return all issued stock before archiving this item.';
  end if;
  if new.quantity::bigint+outstanding>2147483647 then
    raise exception using errcode='22023',message='On-hand and issued quantities together exceed the stock limit.';
  end if;
  return new;
end;
$$;
create trigger academyos_guard_custom_department_stock
before update of quantity,status on public.academyos_custom_department_records
for each row when (old.tool='inventory')
execute function public.academyos_guard_custom_department_stock();
revoke all on function public.academyos_guard_custom_department_stock() from public,anon,authenticated,service_role;

create or replace function public.academyos_read_custom_department(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  campus text:=coalesce(p_campus,scope->'campuses'->0->>'id');
  tool_key text:=coalesce(p_tool,case when (scope->'tools') ? 'register' then 'register'
    when (scope->'tools') ? 'requests' then 'requests' else 'inventory' end);
  record_list jsonb;
  counts jsonb;
  has_more boolean;
  loans_enabled boolean:=(scope->'tools') ?& array['inventory','loans'];
  school_today date:=(scope->>'today')::date;
  loan_counts jsonb:='{"issued":0,"overdue":0}';
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory','loans') or not ((scope->'tools') ? tool_key)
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

  if tool_key='loans' then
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

  return (scope-'departmentId'-'timezone')||jsonb_build_object('campusId',campus,'tool',tool_key,
    'records',record_list,'hasMore',has_more,'counts',counts||loan_counts);
end;
$$;

create function public.academyos_move_custom_department_stock(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_action text,p_id uuid,p_item uuid,p_recipient_type text,p_recipient text,p_quantity integer,p_due_on date
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  item public.academyos_custom_department_records;
  loan public.academyos_custom_department_loans;
begin
  if not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if not ((scope->'tools') ?& array['inventory','loans']) then
    raise exception using errcode='42501',message='Issue and Return is not enabled for your department.';
  end if;
  if p_id is null or p_action is null or p_action not in ('issue','return') then
    raise exception using errcode='22023',message='Choose stock to issue or a loan to return.';
  end if;

  -- Always lock the inventory row before touching the loan.
  select r.* into item from public.academyos_custom_department_records r
  where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=p_campus and r.tool='inventory'
    and r.id=case when p_action='issue' then p_item else
      (select l.item_id from public.academyos_custom_department_loans l where l.id=p_id) end
  for update;
  if not found then
    raise exception using errcode='40001',message='This stock or loan is no longer available for this campus.';
  end if;

  select * into loan from public.academyos_custom_department_loans where id=p_id and item_id=item.id;
  if p_action='return' then
    if loan.returned_at is not null then return; end if;
    update public.academyos_custom_department_loans
      set returned_at=clock_timestamp(),returned_by=p_actor where id=loan.id;
    update public.academyos_custom_department_records set quantity=quantity+loan.quantity,
      revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor where id=item.id;
    return;
  end if;

  if loan.id is not null then
    if loan.issued_by=p_actor and loan.quantity=p_quantity and loan.due_on=p_due_on
      and loan.recipient_type=p_recipient_type and loan.recipient=btrim(p_recipient) then return; end if;
    raise exception using errcode='40001',message='This issue changed. Refresh and try again.';
  end if;
  if p_recipient_type is null or p_recipient_type not in ('person','class','event')
    or p_recipient is null or length(btrim(p_recipient)) not between 1 and 120 or p_recipient ~ '[[:cntrl:]]'
    or p_quantity is null or p_quantity<=0 or p_due_on is null
    or p_due_on not between (scope->>'today')::date and date '2100-12-31' then
    raise exception using errcode='22023',message='Enter a recipient, positive quantity and due date from today onward.';
  end if;
  if item.status<>'active' or p_quantity>item.quantity then
    raise exception using errcode='40001',message='There is not enough available stock to issue this quantity.';
  end if;

  insert into public.academyos_custom_department_loans(
    id,item_id,item_title,recipient_type,recipient,quantity,due_on,issued_by
  ) values(p_id,item.id,item.title,p_recipient_type,btrim(p_recipient),p_quantity,p_due_on,p_actor)
  on conflict(id) do nothing;
  if not found then
    raise exception using errcode='40001',message='This issue changed. Refresh and try again.';
  end if;
  update public.academyos_custom_department_records set quantity=quantity-p_quantity,
    revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor where id=item.id;
end;
$$;
revoke all on function public.academyos_move_custom_department_stock(
  uuid,integer,uuid,text,text,text,uuid,uuid,text,text,integer,date
) from public,anon,authenticated,service_role;
grant execute on function public.academyos_move_custom_department_stock(
  uuid,integer,uuid,text,text,text,uuid,uuid,text,text,integer,date
) to service_role;

notify pgrst,'reload schema';
commit;
