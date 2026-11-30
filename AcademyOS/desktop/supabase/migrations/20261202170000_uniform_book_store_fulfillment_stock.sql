begin;

-- Existing books have no recorded stock. Staff must enter their on-hand count.
alter table public.academyos_uniform_book_store_items
  add column quantity integer not null default 0 check (quantity between 0 and 999999),
  add constraint academyos_store_uniform_quantity check (category='book' or quantity=0);

drop function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean);

create function public.academyos_save_uniform_book_store_item(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_category text,p_name text,p_sizes jsonb,p_archive boolean,p_quantity integer default null
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  campuses jsonb:=public.academyos_uniform_book_store_campuses(p_workspace,p_revision,p_actor,p_member);
  item public.academyos_uniform_book_store_items;
begin
  if not exists(select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_archive is null or (p_archive and p_expected=0)
    or (not p_archive and (
      p_name is null or length(p_name) not between 1 and 100 or p_name<>btrim(p_name) or p_name ~ '[[:cntrl:]]'
      or not public.academyos_valid_uniform_book_store_sizes(p_category,p_sizes)
      or (p_quantity is not null and (p_quantity not between 0 and 999999 or p_category<>'book'))
    )) then
    raise exception using errcode='22023',message='Check the item name, category, sizes and stock counts.';
  end if;

  if p_expected=0 then
    insert into public.academyos_uniform_book_store_items(id,workspace_id,campus_id,category,name,sizes,quantity,updated_by)
    values(p_id,p_workspace,p_campus,p_category,p_name,p_sizes,coalesce(p_quantity,0),p_actor) on conflict(id) do nothing;
    if found then return; end if;
  end if;

  select * into item from public.academyos_uniform_book_store_items
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
    raise exception using errcode='40001',message='This item is no longer in this catalogue. Refresh the store.';
  end if;
  if item.revision=p_expected+1 and item.updated_by=p_actor and (
    (p_archive and item.archived_at is not null) or
    (not p_archive and item.archived_at is null and item.category=p_category
      and item.name=p_name and item.sizes=p_sizes and item.quantity=coalesce(p_quantity,item.quantity))
  ) then return; end if;
  if item.revision<>p_expected or item.archived_at is not null then
    raise exception using errcode='40001',message='This item changed. Refresh the store and review its stock before saving.';
  end if;
  if not p_archive and item.category<>p_category then
    raise exception using errcode='22023',message='An existing item must keep its category.';
  end if;

  update public.academyos_uniform_book_store_items set
    name=case when p_archive then item.name else p_name end,
    sizes=case when p_archive then item.sizes else p_sizes end,
    quantity=case when p_archive then item.quantity else coalesce(p_quantity,item.quantity) end,
    archived_at=case when p_archive then clock_timestamp() end,
    revision=item.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=item.id;
end;
$$;

create or replace function public.academyos_read_uniform_book_store(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_category text,p_page integer
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  campuses jsonb:=public.academyos_uniform_book_store_campuses(p_workspace,p_revision,p_actor,p_member);
  campus text:=coalesce(p_campus,campuses->0->>'id');
  page_size constant integer:=24;
  result jsonb;
begin
  if p_category is null or p_category not in ('all','uniform','book')
    or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid category and catalogue page.';
  end if;
  if p_campus is not null and not exists (
    select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus
  ) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;

  with active_items as not materialized (
    select id,category,name,sizes,quantity,revision from public.academyos_uniform_book_store_items
    where workspace_id=p_workspace and campus_id=campus and archived_at is null
  ), page as (
    select * from active_items where p_category='all' or category=p_category
    order by lower(name),category,id limit page_size+1 offset p_page*page_size
  ), ranked as (
    select page.*,row_number() over(order by lower(name),category,id) as position from page
  ), counts as (
    select jsonb_build_object(
      'items',count(*),
      'uniforms',count(*) filter(where category='uniform'),
      'books',count(*) filter(where category='book'),
      'lowStock',coalesce(sum((
        select count(*) from jsonb_array_elements(sizes) as entry(size)
        where (size->>'quantity')::numeric<=(size->>'minimum')::numeric
      )),0)
    ) as value from active_items
  )
  select jsonb_build_object('campuses',campuses,'campusId',campus,'counts',(select value from counts),
    'items',coalesce(jsonb_agg(to_jsonb(ranked)-'position' order by position)
      filter(where position<=page_size),'[]'),
    'hasMore',count(*)>page_size)
  into result from ranked;
  return result;
end;
$$;

create or replace function public.academyos_fulfill_uniform_book_store_order(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,p_expected integer
)
returns void language plpgsql security definer set search_path=''
as $$
declare
  saved public.academyos_uniform_book_store_orders;
  item public.academyos_uniform_book_store_items;
  line jsonb;
  stock jsonb;
  variant jsonb;
  variant_index integer;
  needed integer;
  available integer;
  book_quantity integer;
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
  -- This also protects orders fulfilled before stock deduction was introduced.
  if saved.status='fulfilled' then return; end if;
  if saved.revision<>p_expected then
    raise exception using errcode='40001',message='This order changed. Refresh the list and review its latest status.';
  end if;

  -- All fulfillments lock catalogue rows in the same order, including multi-item orders.
  perform id from public.academyos_uniform_book_store_items
  where workspace_id=p_workspace and campus_id=p_campus
    and id in (select (entry->>'itemId')::uuid from jsonb_array_elements(saved.items) entry)
  order by id for update;

  for line in select entry from jsonb_array_elements(saved.items) entry loop
    select * into item from public.academyos_uniform_book_store_items
    where id=(line->>'itemId')::uuid and workspace_id=p_workspace and campus_id=p_campus;
    if not found or item.archived_at is not null or item.category is distinct from line->>'category' then
      raise exception using errcode='40001',
        message='An ordered item is no longer available in this campus catalogue. Review the order.';
    end if;

    needed:=(line->>'quantity')::integer;
    stock:=item.sizes;
    book_quantity:=item.quantity;
    if item.category='uniform' then
      select value,(ordinality-1)::integer into variant,variant_index
      from jsonb_array_elements(stock) with ordinality
      where lower(value->>'label')=lower(line->>'size');
      if not found then
        raise exception using errcode='40001',
          message=format('Size %s is no longer available for %s. Review the catalogue.',line->>'size',item.name);
      end if;
      available:=(variant->>'quantity')::integer;
    else
      available:=book_quantity;
    end if;
    if available<needed then
      raise exception using errcode='40001',
        message=format('Insufficient stock for %s%s. Needed %s, available %s.',
          item.name,case when item.category='uniform' then ' (size '||(line->>'size')||')' else '' end,needed,available);
    end if;

    if item.category='uniform' then
      stock:=jsonb_set(stock,array[variant_index::text,'quantity'],to_jsonb(available-needed));
    else
      book_quantity:=available-needed;
    end if;
    update public.academyos_uniform_book_store_items
    set sizes=stock,quantity=book_quantity,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
    where id=item.id;
  end loop;

  update public.academyos_uniform_book_store_orders
  set status='fulfilled',revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=saved.id;
end;
$$;

revoke all on function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean,integer)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean,integer)
to service_role;

notify pgrst,'reload schema';
commit;
