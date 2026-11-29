begin;

create function public.academyos_valid_canteen_order_items(p_items jsonb)
returns boolean language sql immutable security invoker set search_path=''
as $$
  select case
    when jsonb_typeof(p_items) is distinct from 'array' then false
    when jsonb_array_length(p_items) not between 1 and 20 then false
    else not exists (
      select 1 from jsonb_array_elements(p_items) entry
      where not case
        when jsonb_typeof(entry) is distinct from 'object'
          or jsonb_typeof(entry->'name') is distinct from 'string'
          or jsonb_typeof(entry->'quantity') is distinct from 'number' then false
        else (entry - 'name' - 'quantity') = '{}'::jsonb
          and length(entry->>'name') between 1 and 100
          and entry->>'name'=btrim(entry->>'name')
          and entry->>'name' !~ '[[:cntrl:]]'
          and (entry->>'quantity')::numeric between 1 and 999
          and trunc((entry->>'quantity')::numeric)=(entry->>'quantity')::numeric
      end
    )
  end;
$$;

create table public.academyos_canteen_orders (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
  reference text not null check (
    length(reference) between 1 and 100 and reference=btrim(reference) and reference !~ '[[:cntrl:]]'
  ),
  items jsonb not null check (public.academyos_valid_canteen_order_items(items)),
  status text not null default 'pending' check (status in ('pending','preparing','ready','completed','cancelled')),
  revision integer not null default 1 check (revision>0),
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);

create index academyos_canteen_orders_open
  on public.academyos_canteen_orders(workspace_id,campus_id,created_at,id)
  where status in ('pending','preparing','ready');

create index academyos_canteen_orders_closed
  on public.academyos_canteen_orders(workspace_id,campus_id,updated_at desc,id desc)
  where status in ('completed','cancelled');

alter table public.academyos_canteen_orders enable row level security;
revoke all on public.academyos_canteen_orders from public,anon,authenticated,service_role;
grant select,insert(id,workspace_id,campus_id,reference,items,created_by,updated_by),
  update(status,revision,updated_by,updated_at) on public.academyos_canteen_orders to service_role;

create function public.academyos_require_canteen_order_campus(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_scope(p_workspace,p_revision,p_actor,p_member);
begin
  if not exists (
    select 1 from public.academyos_approval_campuses(config,p_member) c(id) where c.id=p_campus
  ) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
end;
$$;

create function public.academyos_read_canteen_orders(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_view text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  page_size constant integer:=24;
  result jsonb;
begin
  perform public.academyos_require_canteen_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_view is null or p_view not in ('open','closed') or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid order view and page.';
  end if;

  with queue as (
    (select id,reference,items,status,revision,created_at,updated_at
      from public.academyos_canteen_orders
      where p_view='open' and workspace_id=p_workspace and campus_id=p_campus
        and status in ('pending','preparing','ready')
      order by created_at,id limit page_size+1 offset p_page*page_size)
    union all
    (select id,reference,items,status,revision,created_at,updated_at
      from public.academyos_canteen_orders
      where p_view='closed' and workspace_id=p_workspace and campus_id=p_campus
        and status in ('completed','cancelled')
      order by updated_at desc,id desc limit page_size+1 offset p_page*page_size)
  ), ranked as (
    select queue.*,row_number() over (
      order by case when p_view='open' then created_at end,
        case when p_view='open' then id end,
        updated_at desc,id desc
    ) as position
    from queue
  )
  select jsonb_build_object(
    'orders',coalesce(jsonb_agg(jsonb_build_object('id',id,'reference',reference,'items',items,
      'status',status,'revision',revision,'createdAt',created_at,'updatedAt',updated_at)
      order by position) filter (where position<=page_size),'[]'),
    'hasMore',count(*)>page_size,
    'openCount',(select count(*) from public.academyos_canteen_orders
      where workspace_id=p_workspace and campus_id=p_campus and status in ('pending','preparing','ready'))
  ) into result from ranked;

  return result;
end;
$$;

create function public.academyos_create_canteen_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_reference text,p_items jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  perform public.academyos_require_canteen_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_reference is null or length(p_reference) not between 1 and 100
    or p_reference<>btrim(p_reference) or p_reference ~ '[[:cntrl:]]'
    or not public.academyos_valid_canteen_order_items(p_items) then
    raise exception using errcode='22023',message='Enter an order reference and valid item quantities.';
  end if;

  insert into public.academyos_canteen_orders(id,workspace_id,campus_id,reference,items,created_by,updated_by)
  values(p_id,p_workspace,p_campus,p_reference,p_items,p_actor,p_actor) on conflict(id) do nothing;
  if found then return; end if;

  if exists (
    select 1 from public.academyos_canteen_orders where id=p_id and workspace_id=p_workspace
      and campus_id=p_campus and created_by=p_actor and reference=p_reference and items=p_items
  ) then return; end if;

  raise exception using errcode='40001',message='This order could not be recorded. Reopen the form and try again.';
end;
$$;

create function public.academyos_update_canteen_order_status(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_status text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  saved public.academyos_canteen_orders;
begin
  perform public.academyos_require_canteen_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_expected is null or p_expected not between 1 and 2147483646
    or p_status is null or p_status not in ('pending','preparing','ready','completed','cancelled') then
    raise exception using errcode='22023',message='Choose a valid order status.';
  end if;

  select * into saved from public.academyos_canteen_orders
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
    raise exception using errcode='40001',message='This order is no longer in this queue. Refresh the order list.';
  end if;

  if saved.status=p_status and (
    saved.revision=p_expected or (saved.revision=p_expected+1 and saved.updated_by=p_actor)
  ) then return; end if;
  if saved.revision<>p_expected then
    raise exception using errcode='40001',message='This order changed. Refresh the list and review its latest status.';
  end if;
  if saved.status in ('completed','cancelled') then
    raise exception using errcode='40001',message='This order is closed.';
  end if;

  update public.academyos_canteen_orders
  set status=p_status,revision=saved.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=saved.id;
end;
$$;

revoke all on function public.academyos_valid_canteen_order_items(jsonb),
  public.academyos_require_canteen_order_campus(uuid,integer,uuid,text,text),
  public.academyos_read_canteen_orders(uuid,integer,uuid,text,text,text,integer),
  public.academyos_create_canteen_order(uuid,integer,uuid,text,text,uuid,text,jsonb),
  public.academyos_update_canteen_order_status(uuid,integer,uuid,text,text,uuid,integer,text)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_valid_canteen_order_items(jsonb),
  public.academyos_require_canteen_order_campus(uuid,integer,uuid,text,text),
  public.academyos_read_canteen_orders(uuid,integer,uuid,text,text,text,integer),
  public.academyos_create_canteen_order(uuid,integer,uuid,text,text,uuid,text,jsonb),
  public.academyos_update_canteen_order_status(uuid,integer,uuid,text,text,uuid,integer,text)
  to service_role;

notify pgrst,'reload schema';
commit;
