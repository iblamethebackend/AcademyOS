begin;

alter table public.academyos_custom_department_records
  add column quantity integer,
  add column minimum_stock integer,
  add column stock_condition text,
  drop constraint academyos_custom_department_records_tool_check,
  drop constraint academyos_custom_department_records_check,
  add constraint custom_department_record_fields check (
    (tool='register' and status in ('active','archived') and due_on is null
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='requests' and status in ('new','in_progress','resolved','cancelled')
      and quantity is null and minimum_stock is null and stock_condition is null)
    or (tool='inventory' and status in ('active','archived') and due_on is null
      and quantity is not null and quantity>=0 and minimum_stock is not null and minimum_stock>=0
      and stock_condition is not null and stock_condition in ('good','fair','damaged'))
  );

create or replace function public.academyos_custom_department_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  department jsonb;
  campuses jsonb;
  linked boolean;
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
  return jsonb_build_object('departmentId',department->>'id','department',department->>'name',
    'tools',department->'customTools','campuses',campuses);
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
    when (scope->'tools') ? 'requests' then 'requests' else 'inventory' end);
  record_list jsonb;
  counts jsonb;
  has_more boolean;
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests','inventory') or not ((scope->'tools') ? tool_key) then
    raise exception using errcode='42501',message='This tool is not enabled for your department.';
  end if;
  if p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid search and page.';
  end if;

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

  select jsonb_build_object(
    'active',count(*) filter(where r.tool='register' and r.status='active' and (scope->'tools') ? 'register'),
    'open',count(*) filter(where r.tool='requests' and r.status in ('new','in_progress') and (scope->'tools') ? 'requests'),
    'lowStock',count(*) filter(where r.tool='inventory' and r.status='active' and r.quantity<r.minimum_stock
      and (scope->'tools') ? 'inventory')
  ) into counts from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus;

  return (scope-'departmentId')||jsonb_build_object('campusId',campus,'tool',tool_key,
    'records',record_list,'hasMore',has_more,'counts',counts);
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

-- Keep the original save signature for register and request clients.
create or replace function public.academyos_save_custom_department_record(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,
  p_id uuid,p_expected integer,p_title text,p_reference text,p_notes text,p_status text,p_due_on date
) returns void language sql security definer set search_path=''
as $$
  select public.academyos_save_custom_department_record(
    p_workspace,p_revision,p_actor,p_member,p_campus,p_tool,p_id,p_expected,p_title,p_reference,p_notes,p_status,p_due_on,
    null::integer,null::integer,null::text
  );
$$;

revoke all on function public.academyos_save_custom_department_record(
  uuid,integer,uuid,text,text,text,uuid,integer,text,text,text,text,date,integer,integer,text
) from public,anon,authenticated,service_role;
grant execute on function public.academyos_save_custom_department_record(
  uuid,integer,uuid,text,text,text,uuid,integer,text,text,text,text,date,integer,integer,text
) to service_role;

notify pgrst,'reload schema';
commit;
