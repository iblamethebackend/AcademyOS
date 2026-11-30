begin;

create function public.academyos_valid_uniform_book_store_order_items(p_items jsonb)
returns boolean language sql immutable security invoker set search_path=''
as $$
  select case
    when jsonb_typeof(p_items) is distinct from 'array' then false
    when jsonb_array_length(p_items) not between 1 and 20 then false
    else not exists (
      select 1 from jsonb_array_elements(p_items) as entry(line)
      where not case
        when jsonb_typeof(line) is distinct from 'object'
          or jsonb_typeof(line->'itemId') is distinct from 'string'
          or jsonb_typeof(line->'quantity') is distinct from 'number'
          or not(line ? 'size') then false
        else line-'itemId'-'quantity'-'size'='{}'::jsonb
          and line->>'itemId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          and (line->>'quantity')::numeric between 1 and 999
          and trunc((line->>'quantity')::numeric)=(line->>'quantity')::numeric
          and (jsonb_typeof(line->'size')='null' or (
            jsonb_typeof(line->'size')='string' and length(btrim(line->>'size')) between 1 and 32
            and line->>'size' !~ '[[:cntrl:]]'
          ))
        end
    )
  end;
$$;

create table public.academyos_uniform_book_store_orders (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(campus_id) between 1 and 64 and campus_id=btrim(campus_id)),
  reference text not null check (
    length(reference) between 1 and 100 and reference=btrim(reference) and reference !~ '[[:cntrl:]]'
  ),
  items jsonb not null check (
    case when jsonb_typeof(items)='array' then jsonb_array_length(items) between 1 and 20 else false end
  ),
  status text not null default 'pending' check (status in ('pending','fulfilled')),
  revision integer not null default 1 check (revision>0),
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);

create index academyos_uniform_book_store_orders_pending
  on public.academyos_uniform_book_store_orders(workspace_id,campus_id,created_at,id)
  where status='pending';

create index academyos_uniform_book_store_orders_fulfilled
  on public.academyos_uniform_book_store_orders(workspace_id,campus_id,updated_at desc,id desc)
  where status='fulfilled';

alter table public.academyos_uniform_book_store_orders enable row level security;
revoke all on public.academyos_uniform_book_store_orders from public,anon,authenticated,service_role;

create function public.academyos_require_uniform_book_store_order_campus(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  campuses jsonb:=public.academyos_uniform_book_store_campuses(p_workspace,p_revision,p_actor,p_member);
begin
  if not exists (select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
end;
$$;

create function public.academyos_read_uniform_book_store_orders(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_view text,p_page integer
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  page_size constant integer:=24;
  result jsonb;
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_view is null or p_view not in ('pending','fulfilled') or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid order view and page.';
  end if;

  with queue as (
    (select id,reference,items,status,revision,created_at,updated_at
      from public.academyos_uniform_book_store_orders
      where p_view='pending' and workspace_id=p_workspace and campus_id=p_campus and status='pending'
      order by created_at,id limit page_size+1 offset p_page*page_size)
    union all
    (select id,reference,items,status,revision,created_at,updated_at
      from public.academyos_uniform_book_store_orders
      where p_view='fulfilled' and workspace_id=p_workspace and campus_id=p_campus and status='fulfilled'
      order by updated_at desc,id desc limit page_size+1 offset p_page*page_size)
  ), ranked as (
    select queue.*,row_number() over (
      order by case when p_view='pending' then created_at end,
        case when p_view='pending' then id end,
        updated_at desc,id desc
    ) as position
    from queue
  )
  select jsonb_build_object(
    'orders',coalesce(jsonb_agg(jsonb_build_object('id',id,'reference',reference,'items',items,
      'status',status,'revision',revision,'createdAt',created_at,'updatedAt',updated_at)
      order by position) filter (where position<=page_size),'[]'),
    'hasMore',count(*)>page_size,
    'pendingCount',(select count(*) from public.academyos_uniform_book_store_orders
      where workspace_id=p_workspace and campus_id=p_campus and status='pending')
  ) into result from ranked;

  return result;
end;
$$;

create function public.academyos_find_uniform_book_store_order_items(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_query text
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  query text:=lower(btrim(coalesce(p_query,'')));
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if length(query)>100 or query ~ '[[:cntrl:]]' then
    raise exception using errcode='22023',message='Enter up to 100 characters to find a catalogue item.';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(matches) order by lower(name),category,id),'[]')
    from (
      select item.id,item.category,item.name,item.sizes
      from public.academyos_uniform_book_store_items item
      where item.workspace_id=p_workspace and item.campus_id=p_campus and item.archived_at is null
        and (query='' or strpos(lower(item.name),query)>0)
      order by lower(item.name),item.category,item.id limit 12
    ) matches
  );
end;
$$;

create function public.academyos_uniform_book_store_order_request(p_items jsonb)
returns jsonb language sql immutable security invoker set search_path=''
as $$
  select jsonb_agg(jsonb_build_object(
    'itemId',(entry.line->>'itemId')::uuid,
    'size',lower(btrim(entry.line->>'size')),
    'quantity',(entry.line->>'quantity')::numeric::integer
  ) order by entry.position)
  from jsonb_array_elements(p_items) with ordinality as entry(line,position);
$$;

create function public.academyos_create_uniform_book_store_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_reference text,p_items jsonb
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  requested jsonb;
  snapshot jsonb;
  saved public.academyos_uniform_book_store_orders;
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_reference is null or length(p_reference) not between 1 and 100
    or p_reference<>btrim(p_reference) or p_reference ~ '[[:cntrl:]]'
    or not public.academyos_valid_uniform_book_store_order_items(p_items) then
    raise exception using errcode='22023',message='Enter an order reference and valid catalogue items, sizes and quantities.';
  end if;

  requested:=public.academyos_uniform_book_store_order_request(p_items);
  if exists (
    select 1 from jsonb_array_elements(requested) as entry(line)
    group by line->>'itemId',line->>'size' having count(*)>1
  ) then
    raise exception using errcode='22023',message='Use one order line for each item and size.';
  end if;

  select * into saved from public.academyos_uniform_book_store_orders
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus;

  if not found then
    -- Stabilize active catalogue rows while resolving sizes and snapshotting names.
    with requested_lines as materialized (
      select (entry.line->>'itemId')::uuid as item_id,entry.line->>'size' as requested_size,
        (entry.line->>'quantity')::integer as quantity,entry.position
      from jsonb_array_elements(requested) with ordinality as entry(line,position)
    ), catalogue as materialized (
      select item.id,item.category,item.name,item.sizes
      from public.academyos_uniform_book_store_items item
      where item.workspace_id=p_workspace and item.campus_id=p_campus and item.archived_at is null
        and item.id in (select item_id from requested_lines)
      order by item.id for share
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'itemId',item.id,'category',item.category,'name',item.name,'size',variant.label,'quantity',line.quantity
    ) order by line.position),'[]') into snapshot
    from requested_lines line
    join catalogue item on item.id=line.item_id
    left join lateral (
      select size->>'label' as label from jsonb_array_elements(item.sizes) as entry(size)
      where lower(size->>'label')=line.requested_size
    ) variant on item.category='uniform'
    where (item.category='book' and line.requested_size is null)
      or (item.category='uniform' and variant.label is not null);

    if jsonb_array_length(snapshot)<>jsonb_array_length(requested) then
      raise exception using errcode='22023',message='An item or size is no longer available in this campus catalogue.';
    end if;

    insert into public.academyos_uniform_book_store_orders(id,workspace_id,campus_id,reference,items,created_by,updated_by)
    values (p_id,p_workspace,p_campus,p_reference,snapshot,p_actor,p_actor) on conflict(id) do nothing;
    if found then return; end if;

    select * into saved from public.academyos_uniform_book_store_orders
    where id=p_id and workspace_id=p_workspace and campus_id=p_campus;
  end if;

  -- The original snapshot still identifies retries after a catalogue name or size changes.
  if saved.created_by=p_actor and saved.reference=p_reference
    and public.academyos_uniform_book_store_order_request(saved.items)=requested then
    return;
  end if;
  raise exception using errcode='40001',message='This order could not be recorded. Reopen the form and try again.';
end;
$$;

create function public.academyos_fulfill_uniform_book_store_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,p_expected integer
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  saved public.academyos_uniform_book_store_orders;
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_id is null or p_expected is null or p_expected not between 1 and 2147483646 then
    raise exception using errcode='22023',message='Choose a valid order to fulfill.';
  end if;

  select * into saved from public.academyos_uniform_book_store_orders
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
    raise exception using errcode='40001',message='This order is no longer in this queue. Refresh the order list.';
  end if;
  if saved.status='fulfilled' and (
    saved.revision=p_expected or (saved.revision=p_expected+1 and saved.updated_by=p_actor)
  ) then return; end if;
  if saved.revision<>p_expected then
    raise exception using errcode='40001',message='This order changed. Refresh the list and review its latest status.';
  end if;

  update public.academyos_uniform_book_store_orders
  set status='fulfilled',revision=saved.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=saved.id;
end;
$$;

revoke all on function public.academyos_valid_uniform_book_store_order_items(jsonb),
  public.academyos_require_uniform_book_store_order_campus(uuid,integer,uuid,text,text),
  public.academyos_read_uniform_book_store_orders(uuid,integer,uuid,text,text,text,integer),
  public.academyos_find_uniform_book_store_order_items(uuid,integer,uuid,text,text,text),
  public.academyos_uniform_book_store_order_request(jsonb),
  public.academyos_create_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,text,jsonb),
  public.academyos_fulfill_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_uniform_book_store_orders(uuid,integer,uuid,text,text,text,integer),
  public.academyos_find_uniform_book_store_order_items(uuid,integer,uuid,text,text,text),
  public.academyos_create_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,text,jsonb),
  public.academyos_fulfill_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,integer)
  to service_role;

notify pgrst,'reload schema';
commit;
