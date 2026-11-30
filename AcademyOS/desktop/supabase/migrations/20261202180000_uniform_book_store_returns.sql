begin;

create table public.academyos_uniform_book_store_returns (
  id uuid primary key,
  order_id uuid not null references public.academyos_uniform_book_store_orders(id) on delete cascade,
  items jsonb not null check (public.academyos_valid_uniform_book_store_order_items(items)),
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp()
);
create index academyos_uniform_book_store_returns_order on public.academyos_uniform_book_store_returns(order_id);
alter table public.academyos_uniform_book_store_returns enable row level security;
revoke all on public.academyos_uniform_book_store_returns from public,anon,authenticated,service_role;

create function public.academyos_return_uniform_book_store_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_order uuid,p_expected integer,p_id uuid,p_items jsonb
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  saved public.academyos_uniform_book_store_orders;
  previous public.academyos_uniform_book_store_returns;
  requested jsonb;
  line jsonb;
  original jsonb;
  returned integer;
  return_quantity integer;
  item public.academyos_uniform_book_store_items;
  stock jsonb;
  variant jsonb;
  variant_index integer;
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_order is null or p_id is null or p_expected is null or p_expected not between 1 and 2147483646
    or p_items is null or not public.academyos_valid_uniform_book_store_order_items(p_items) then
    raise exception using errcode='22023',message='Choose items and valid return quantities.';
  end if;
  requested:=public.academyos_uniform_book_store_order_request(p_items);
  if exists(select 1 from jsonb_array_elements(requested) as entry(value)
    group by entry.value->>'itemId',entry.value->>'size' having count(*)>1) then
    raise exception using errcode='22023',message='Choose each item and size once.';
  end if;

  select * into saved from public.academyos_uniform_book_store_orders
  where id=p_order and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found or saved.status<>'fulfilled' then
    raise exception using errcode='40001',message='Choose a fulfilled order in this campus.';
  end if;
  select * into previous from public.academyos_uniform_book_store_returns where id=p_id;
  if found then
    if previous.order_id=p_order and previous.created_by=p_actor and previous.items=requested then return; end if;
    raise exception using errcode='40001',message='This return reference was already used. Refresh the order.';
  end if;
  if saved.revision<>p_expected then
    raise exception using errcode='40001',message='This order changed. Close the form and refresh its returned quantities.';
  end if;

  -- Serialize stock changes in the same item order as fulfillment.
  perform id from public.academyos_uniform_book_store_items
  where workspace_id=p_workspace and campus_id=p_campus
    and id in (select (entry.value->>'itemId')::uuid from jsonb_array_elements(requested) as entry(value))
  order by id for update;

  for line in select value from jsonb_array_elements(requested) loop
    select value into original from jsonb_array_elements(saved.items)
    where (value->>'itemId')::uuid=(line->>'itemId')::uuid
      and lower(value->>'size') is not distinct from line->>'size';
    if not found then
      raise exception using errcode='40001',message='A returned item or size does not belong to this order.';
    end if;
    select coalesce(sum((entry->>'quantity')::integer),0) into returned
    from public.academyos_uniform_book_store_returns r cross join lateral jsonb_array_elements(r.items) entry
    where r.order_id=p_order and entry->>'itemId'=line->>'itemId'
      and entry->>'size' is not distinct from line->>'size';
    return_quantity:=(line->>'quantity')::integer;
    if returned+return_quantity>(original->>'quantity')::integer then
      raise exception using errcode='40001',message='The return exceeds the quantity still eligible. Refresh the order.';
    end if;

    select * into item from public.academyos_uniform_book_store_items
    where id=(line->>'itemId')::uuid and workspace_id=p_workspace and campus_id=p_campus;
    if not found or item.category is distinct from original->>'category' then
      raise exception using errcode='40001',message='The original catalogue item is unavailable. Review the order.';
    end if;
    stock:=item.sizes;
    if item.category='uniform' then
      select value,(ordinality-1)::integer into variant,variant_index
      from jsonb_array_elements(stock) with ordinality where lower(value->>'label')=line->>'size';
      if not found then
        if jsonb_array_length(stock)>=24 then
          raise exception using errcode='40001',message='The original size needs a free catalogue size slot before this return.';
        end if;
        stock:=stock||jsonb_build_array(jsonb_build_object('label',original->>'size','quantity',return_quantity,'minimum',0));
      else
        if (variant->>'quantity')::integer+return_quantity>999999 then
          raise exception using errcode='40001',message='This return would exceed the maximum stock count.';
        end if;
        stock:=jsonb_set(stock,array[variant_index::text,'quantity'],to_jsonb((variant->>'quantity')::integer+return_quantity));
      end if;
    elsif item.quantity+return_quantity>999999 then
      raise exception using errcode='40001',message='This return would exceed the maximum stock count.';
    end if;
    -- Archived items retain their archived state while their physical stock is restored.
    update public.academyos_uniform_book_store_items
    set sizes=stock,quantity=case when category='book' then item.quantity+return_quantity else item.quantity end,
      revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
    where id=item.id;
  end loop;

  insert into public.academyos_uniform_book_store_returns(id,order_id,items,created_by)
  values(p_id,p_order,requested,p_actor);
  -- Preserve fulfillment time while rejecting stale return forms.
  update public.academyos_uniform_book_store_orders set revision=revision+1 where id=p_order;
end;
$$;

revoke all on function public.academyos_return_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,integer,uuid,jsonb)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_return_uniform_book_store_order(uuid,integer,uuid,text,text,uuid,integer,uuid,jsonb)
to service_role;

create or replace function public.academyos_read_uniform_book_store_orders(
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
      'status',status,'revision',revision,'createdAt',created_at,'updatedAt',updated_at,
      'returnedItems',coalesce((
        select jsonb_agg(totals) from (
          select entry->>'itemId' as "itemId",entry->>'size' as size,sum((entry->>'quantity')::integer) as quantity
          from public.academyos_uniform_book_store_returns r
          cross join lateral jsonb_array_elements(r.items) entry
          where r.order_id=ranked.id group by entry->>'itemId',entry->>'size'
        ) totals
      ),'[]'))
      order by position) filter (where position<=page_size),'[]'),
    'hasMore',count(*)>page_size,
    'pendingCount',(select count(*) from public.academyos_uniform_book_store_orders
      where workspace_id=p_workspace and campus_id=p_campus and status='pending')
  ) into result from ranked;

  return result;
end;
$$;

notify pgrst,'reload schema';
commit;
