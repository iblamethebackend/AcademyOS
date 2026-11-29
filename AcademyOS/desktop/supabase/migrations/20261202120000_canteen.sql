begin;

create function public.academyos_valid_canteen_allergens(p_allergens text[])
returns boolean language sql immutable security invoker set search_path=''
as $$
  select p_allergens is null or (
    p_allergens <@ array['celery','gluten','crustaceans','eggs','fish','lupin','milk','molluscs',
      'mustard','peanuts','sesame','soy','sulphites','tree_nuts']
    and cardinality(p_allergens) = (select count(distinct label) from unnest(p_allergens) label)
  );
$$;

create table public.academyos_canteen_dishes (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
  school_date date not null check (school_date between date '0001-01-01' and date '9999-12-31'),
  meal text not null check (meal in ('breakfast','lunch','snack','dinner')),
  name text not null check (length(name) between 1 and 100 and name=btrim(name) and name !~ '[[:cntrl:]]'),
  allergens text[] check (public.academyos_valid_canteen_allergens(allergens)),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create unique index academyos_canteen_dish_name
  on public.academyos_canteen_dishes(workspace_id,campus_id,school_date,meal,lower(name))
  where archived_at is null;

create table public.academyos_canteen_stock (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(btrim(campus_id)) between 1 and 64),
  name text not null check (length(name) between 1 and 100 and name=btrim(name) and name !~ '[[:cntrl:]]'),
  unit text not null check (length(unit) between 1 and 32 and unit=btrim(unit) and unit !~ '[[:cntrl:]]'),
  quantity numeric(12,3) not null check (quantity>=0 and quantity<1000000000),
  minimum numeric(12,3) not null check (minimum>=0 and minimum<1000000000),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create unique index academyos_canteen_stock_name
  on public.academyos_canteen_stock(workspace_id,campus_id,lower(name))
  where archived_at is null;

alter table public.academyos_canteen_dishes enable row level security;
alter table public.academyos_canteen_stock enable row level security;
revoke all on public.academyos_canteen_dishes,public.academyos_canteen_stock from public,anon,authenticated,service_role;
grant select,insert,update(meal,name,allergens,revision,updated_by,updated_at,archived_at)
  on public.academyos_canteen_dishes to service_role;
grant select,insert,update(name,unit,quantity,minimum,revision,updated_by,updated_at,archived_at)
  on public.academyos_canteen_stock to service_role;

create function public.academyos_canteen_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  linked boolean;
begin
  select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  if not found then
    raise exception using errcode='40001',message='School assignments changed. Refresh Canteen and try again.';
  end if;

  select m into member from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active';
  if member is null or p_actor is null then
    raise exception using errcode='42501',message='An active Canteen assignment is required.';
  end if;

  perform 1 from public.academyos_invitations i where i.workspace_id=p_workspace and i.member_id=p_member
    and i.user_id=p_actor and i.email=lower(member->>'email') and i.status='accepted' for share;
  linked:=found;

  if (linked and member->>'role'='Canteen') or ((linked or school.owner_id=p_actor) and exists (
    select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
    where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Canteen'
  )) then return school.configuration; end if;

  raise exception using errcode='42501',message='An active Canteen assignment is required.';
end;
$$;

create function public.academyos_read_canteen(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,
  p_campus text,p_today date,p_date date,p_stock_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_scope(p_workspace,p_revision,p_actor,p_member);
  campuses jsonb;
  selected_campus text;
  menu_date date:=coalesce(p_date,p_today);
  stock_page_size constant integer:=24;
  menu_counts jsonb;
  stock_counts jsonb;
  stock_rows jsonb;
  more_stock boolean;
begin
  if p_today is null or not isfinite(p_today) or menu_date not between date '0001-01-01' and date '9999-12-31'
    or p_stock_page is null or p_stock_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Check the menu date and stock page.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
  into campuses from jsonb_array_elements(config->'campuses') c
  where c->>'id' in (select public.academyos_approval_campuses(config,p_member));
  if p_campus is not null and not exists (select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  selected_campus:=coalesce(p_campus,campuses->0->>'id');

  select jsonb_build_object('todayDishes',count(*),'unreviewedToday',count(*) filter(where allergens is null))
  into menu_counts from public.academyos_canteen_dishes
  where workspace_id=p_workspace and campus_id=selected_campus and school_date=p_today and archived_at is null;

  select jsonb_build_object('stockItems',count(*),'lowStock',count(*) filter(where quantity<=minimum))
  into stock_counts from public.academyos_canteen_stock
  where workspace_id=p_workspace and campus_id=selected_campus and archived_at is null;

  with page as (
    select id,name,unit,quantity,minimum,revision from public.academyos_canteen_stock
    where workspace_id=p_workspace and campus_id=selected_campus and archived_at is null
    order by lower(name),id limit stock_page_size + 1 offset p_stock_page * stock_page_size
  ), numbered as (
    select page.*,row_number() over(order by lower(name),id) as position from page
  )
  select coalesce(jsonb_agg(to_jsonb(numbered)-'position' order by position)
    filter(where position<=stock_page_size),'[]'),count(*)>stock_page_size
  into stock_rows,more_stock from numbered;

  return jsonb_build_object('today',p_today,'date',menu_date,'campuses',campuses,'campusId',selected_campus,
    'counts',menu_counts||stock_counts,'stock',stock_rows,'hasMoreStock',more_stock,
    'dishes',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'meal',meal,
      'allergens',allergens,'revision',revision) order by lower(name),id),'[]')
      from public.academyos_canteen_dishes
      where workspace_id=p_workspace and campus_id=selected_campus and school_date=menu_date and archived_at is null));
end;
$$;

create function public.academyos_save_canteen_dish(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_archive boolean,p_date date,p_meal text,p_name text,p_allergens text[]
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_scope(p_workspace,p_revision,p_actor,p_member);
  dish public.academyos_canteen_dishes;
begin
  if not exists (select 1 from public.academyos_approval_campuses(config,p_member) c(id) where c.id=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_archive is null or (p_archive and p_expected=0)
    or p_date is null or p_date not between date '0001-01-01' and date '9999-12-31'
    or (not p_archive and (p_meal is null or p_meal not in ('breakfast','lunch','snack','dinner')
      or p_name is null or not public.academyos_valid_canteen_allergens(p_allergens))) then
    raise exception using errcode='22023',message='Check the dish and its allergen labels.';
  end if;

  if p_expected=0 then
    insert into public.academyos_canteen_dishes(id,workspace_id,campus_id,school_date,meal,name,allergens,updated_by)
    values(p_id,p_workspace,p_campus,p_date,p_meal,p_name,p_allergens,p_actor) on conflict(id) do nothing;
    if found then return; end if;
  end if;

  select * into dish from public.academyos_canteen_dishes
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus and school_date=p_date for update;
  if not found then
    raise exception using errcode='40001',message='This dish is no longer on this menu. Refresh the menu.';
  end if;
  if dish.revision=p_expected+1 and dish.updated_by=p_actor and (
    (p_archive and dish.archived_at is not null) or
    (not p_archive and dish.archived_at is null and dish.meal=p_meal and dish.name=p_name
      and dish.allergens is not distinct from p_allergens)
  ) then return; end if;
  if dish.revision<>p_expected or dish.archived_at is not null then
    raise exception using errcode='40001',message='This dish changed. Refresh the menu and review it before saving.';
  end if;

  update public.academyos_canteen_dishes set
    meal=case when p_archive then dish.meal else p_meal end,
    name=case when p_archive then dish.name else p_name end,
    allergens=case when p_archive then dish.allergens else p_allergens end,
    archived_at=case when p_archive then clock_timestamp() end,
    revision=dish.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=dish.id;
end;
$$;

create function public.academyos_save_canteen_stock(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_archive boolean,p_name text,p_unit text,p_quantity numeric,p_minimum numeric
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  config jsonb:=public.academyos_canteen_scope(p_workspace,p_revision,p_actor,p_member);
  item public.academyos_canteen_stock;
begin
  if not exists (select 1 from public.academyos_approval_campuses(config,p_member) c(id) where c.id=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_archive is null or (p_archive and p_expected=0) or (not p_archive and (
      p_name is null or p_unit is null or p_quantity is null or p_minimum is null
      or not (p_quantity>=0 and p_quantity<1000000000 and p_minimum>=0 and p_minimum<1000000000)
      or p_quantity<>trunc(p_quantity,3) or p_minimum<>trunc(p_minimum,3)
    )) then raise exception using errcode='22023',message='Check the item, unit and quantities.'; end if;

  if p_expected=0 then
    insert into public.academyos_canteen_stock(id,workspace_id,campus_id,name,unit,quantity,minimum,updated_by)
    values(p_id,p_workspace,p_campus,p_name,p_unit,p_quantity,p_minimum,p_actor) on conflict(id) do nothing;
    if found then return; end if;
  end if;

  select * into item from public.academyos_canteen_stock
  where id=p_id and workspace_id=p_workspace and campus_id=p_campus for update;
  if not found then
    raise exception using errcode='40001',message='This item is no longer in this stock register. Refresh the register.';
  end if;
  if item.revision=p_expected+1 and item.updated_by=p_actor and (
    (p_archive and item.archived_at is not null) or
    (not p_archive and item.archived_at is null and item.name=p_name and item.unit=p_unit
      and item.quantity=p_quantity and item.minimum=p_minimum)
  ) then return; end if;
  if item.revision<>p_expected or item.archived_at is not null then
    raise exception using errcode='40001',message='This item changed. Refresh stock and review the latest count before saving.';
  end if;

  update public.academyos_canteen_stock set
    name=case when p_archive then item.name else p_name end,
    unit=case when p_archive then item.unit else p_unit end,
    quantity=case when p_archive then item.quantity else p_quantity end,
    minimum=case when p_archive then item.minimum else p_minimum end,
    archived_at=case when p_archive then clock_timestamp() end,
    revision=item.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=item.id;
end;
$$;

revoke all on function public.academyos_valid_canteen_allergens(text[]),
  public.academyos_canteen_scope(uuid,integer,uuid,text),
  public.academyos_read_canteen(uuid,integer,uuid,text,text,date,date,integer),
  public.academyos_save_canteen_dish(uuid,integer,uuid,text,text,uuid,integer,boolean,date,text,text,text[]),
  public.academyos_save_canteen_stock(uuid,integer,uuid,text,text,uuid,integer,boolean,text,text,numeric,numeric)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_valid_canteen_allergens(text[]),
  public.academyos_canteen_scope(uuid,integer,uuid,text),
  public.academyos_read_canteen(uuid,integer,uuid,text,text,date,date,integer),
  public.academyos_save_canteen_dish(uuid,integer,uuid,text,text,uuid,integer,boolean,date,text,text,text[]),
  public.academyos_save_canteen_stock(uuid,integer,uuid,text,text,uuid,integer,boolean,text,text,numeric,numeric)
  to service_role;

notify pgrst,'reload schema';
commit;
