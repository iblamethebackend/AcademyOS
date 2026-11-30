begin;
alter table public.academyos_uniform_book_store_items add column minimum integer not null default 0
  check (minimum between 0 and 999999),
  add constraint academyos_store_uniform_minimum check (category='book' or minimum=0);
drop function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean,integer);

create function public.academyos_save_uniform_book_store_item(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_category text,p_name text,p_sizes jsonb,p_archive boolean,p_quantity integer default null,p_minimum integer default null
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
      or (p_minimum is not null and (p_minimum not between 0 and 999999 or p_category<>'book'))
    )) then
    raise exception using errcode='22023',message='Check the item name, category, sizes and stock counts.';
  end if;

  if p_expected=0 then
    insert into public.academyos_uniform_book_store_items(id,workspace_id,campus_id,category,name,sizes,quantity,minimum,updated_by)
    values(p_id,p_workspace,p_campus,p_category,p_name,p_sizes,coalesce(p_quantity,0),coalesce(p_minimum,0),p_actor) on conflict(id) do nothing;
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
      and item.name=p_name and item.sizes=p_sizes and item.quantity=coalesce(p_quantity,item.quantity)
      and item.minimum=coalesce(p_minimum,item.minimum))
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
    minimum=case when p_archive then item.minimum else coalesce(p_minimum,item.minimum) end,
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
    select id,category,name,sizes,quantity,minimum,revision from public.academyos_uniform_book_store_items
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
      'lowStock',count(*) filter(where category='book' and quantity<minimum)+coalesce(sum((
        select count(*) from jsonb_array_elements(sizes) as entry(size)
        where (size->>'quantity')::numeric<(size->>'minimum')::numeric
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

revoke all on function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean,integer,integer)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean,integer,integer)
to service_role;

create table public.academyos_store_stock_alerts (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.academyos_uniform_book_store_items(id) on delete cascade,
  size_key text not null,
  size_label text,
  quantity integer not null,
  minimum integer not null,
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create unique index academyos_store_stock_alerts_active
  on public.academyos_store_stock_alerts(item_id,size_key) where resolved_at is null;
create table public.academyos_store_stock_alert_reads (
  alert_id uuid not null references public.academyos_store_stock_alerts(id) on delete cascade,
  actor_id uuid not null,
  seen_at timestamptz not null default clock_timestamp(),
  primary key(alert_id,actor_id)
);
alter table public.academyos_store_stock_alerts enable row level security;
alter table public.academyos_store_stock_alert_reads enable row level security;
revoke all on public.academyos_store_stock_alerts,public.academyos_store_stock_alert_reads from public,anon,authenticated,service_role;

create function public.academyos_sync_store_stock_alerts(p_item uuid)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  item public.academyos_uniform_book_store_items;
  low_variants jsonb;
  variant jsonb;
begin
  select * into item from public.academyos_uniform_book_store_items where id=p_item;
  if not found then return; end if;
  if item.archived_at is not null then low_variants:='[]'::jsonb;
  elsif item.category='book' then
    low_variants:=case when item.quantity<item.minimum then
      jsonb_build_array(jsonb_build_object('key','','label',null,'quantity',item.quantity,'minimum',item.minimum))
      else '[]'::jsonb end;
  else
    select coalesce(jsonb_agg(jsonb_build_object('key',lower(value->>'label'),'label',value->>'label',
      'quantity',(value->>'quantity')::integer,'minimum',(value->>'minimum')::integer)),'[]')
    into low_variants from jsonb_array_elements(item.sizes)
    where (value->>'quantity')::integer<(value->>'minimum')::integer;
  end if;
  update public.academyos_store_stock_alerts a set resolved_at=clock_timestamp()
  where a.item_id=p_item and a.resolved_at is null
    and not exists(select 1 from jsonb_array_elements(low_variants) v where v->>'key'=a.size_key);
  for variant in select value from jsonb_array_elements(low_variants) loop
    insert into public.academyos_store_stock_alerts(item_id,size_key,size_label,quantity,minimum)
    values(p_item,variant->>'key',variant->>'label',(variant->>'quantity')::integer,(variant->>'minimum')::integer)
    on conflict(item_id,size_key) where resolved_at is null do update
      set size_label=excluded.size_label,quantity=excluded.quantity,minimum=excluded.minimum;
  end loop;
end;
$$;

create function public.academyos_notify_store_low_stock()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  perform public.academyos_sync_store_stock_alerts(new.id);
  return new;
end;
$$;
create trigger academyos_notify_store_low_stock
after insert or update of quantity,minimum,sizes,archived_at on public.academyos_uniform_book_store_items
for each row execute function public.academyos_notify_store_low_stock();

-- Include stock already below its configured level when this release is installed.
select public.academyos_sync_store_stock_alerts(id) from public.academyos_uniform_book_store_items;

create function public.academyos_read_store_stock_alerts(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare result jsonb;
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid alert page.';
  end if;
  with active as (
    select a.id,i.name,a.size_label as size,a.quantity,a.minimum,a.created_at as "createdAt",
      exists(select 1 from public.academyos_store_stock_alert_reads r where r.alert_id=a.id and r.actor_id=p_actor) as seen
    from public.academyos_store_stock_alerts a join public.academyos_uniform_book_store_items i on i.id=a.item_id
    where i.workspace_id=p_workspace and i.campus_id=p_campus and i.archived_at is null and a.resolved_at is null
  ), page as (
    select * from active order by seen,"createdAt" desc,id limit 25 offset p_page*24
  ), ranked as (
    select *,row_number() over(order by seen,"createdAt" desc,id) as position from page
  )
  select jsonb_build_object('alerts',coalesce(jsonb_agg(to_jsonb(ranked)-'position' order by position)
    filter(where position<=24),'[]'),'hasMore',count(*)>24,
    'unreadCount',(select count(*) from active where not seen)) into result from ranked;
  return result;
end;
$$;

create function public.academyos_see_store_stock_alert(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_alert uuid
) returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.academyos_require_uniform_book_store_order_campus(p_workspace,p_revision,p_actor,p_member,p_campus);
  if not exists(select 1 from public.academyos_store_stock_alerts a
    join public.academyos_uniform_book_store_items i on i.id=a.item_id
    where a.id=p_alert and i.workspace_id=p_workspace and i.campus_id=p_campus
      and i.archived_at is null and a.resolved_at is null) then
    raise exception using errcode='40001',message='This alert has resolved or is unavailable. Refresh the alerts.';
  end if;
  insert into public.academyos_store_stock_alert_reads(alert_id,actor_id)
  values(p_alert,p_actor) on conflict do nothing;
end;
$$;

revoke all on function public.academyos_sync_store_stock_alerts(uuid),
  public.academyos_notify_store_low_stock(),
  public.academyos_read_store_stock_alerts(uuid,integer,uuid,text,text,integer),
  public.academyos_see_store_stock_alert(uuid,integer,uuid,text,text,uuid)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_store_stock_alerts(uuid,integer,uuid,text,text,integer),
  public.academyos_see_store_stock_alert(uuid,integer,uuid,text,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
