begin;

create function public.academyos_valid_uniform_book_store_sizes(p_category text,p_sizes jsonb)
returns boolean language sql immutable security invoker set search_path=''
as $$
  select case
    when p_category is null or p_category not in ('uniform','book')
      or jsonb_typeof(p_sizes) is distinct from 'array' then false
    when p_category='book' then jsonb_array_length(p_sizes)=0
    when jsonb_array_length(p_sizes) not between 1 and 24 then false
    else not exists (
      select 1 from jsonb_array_elements(p_sizes) as entry(size)
      where not case
        when jsonb_typeof(size) is distinct from 'object'
          or jsonb_typeof(size->'label') is distinct from 'string'
          or jsonb_typeof(size->'quantity') is distinct from 'number'
          or jsonb_typeof(size->'minimum') is distinct from 'number' then false
        else size-'label'-'quantity'-'minimum'='{}'::jsonb
          and length(size->>'label') between 1 and 32
          and size->>'label'=btrim(size->>'label') and size->>'label' !~ '[[:cntrl:]]'
          and (size->>'quantity')::numeric between 0 and 999999
          and (size->>'minimum')::numeric between 0 and 999999
          and trunc((size->>'quantity')::numeric)=(size->>'quantity')::numeric
          and trunc((size->>'minimum')::numeric)=(size->>'minimum')::numeric
        end
    ) and jsonb_array_length(p_sizes)=(
      select count(distinct lower(size->>'label')) from jsonb_array_elements(p_sizes) as entry(size)
    )
  end;
$$;

create table public.academyos_uniform_book_store_items (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  campus_id text not null check (length(campus_id) between 1 and 64 and campus_id=btrim(campus_id)),
  category text not null check (category in ('uniform','book')),
  name text not null check (length(name) between 1 and 100 and name=btrim(name) and name !~ '[[:cntrl:]]'),
  sizes jsonb not null check (public.academyos_valid_uniform_book_store_sizes(category,sizes)),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  archived_at timestamptz
);

create unique index academyos_uniform_book_store_active_name
  on public.academyos_uniform_book_store_items(workspace_id,campus_id,category,lower(name))
  where archived_at is null;

alter table public.academyos_uniform_book_store_items enable row level security;
revoke all on public.academyos_uniform_book_store_items from public,anon,authenticated,service_role;

create function public.academyos_uniform_book_store_campuses(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  linked boolean;
begin
  select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  if not found then
    raise exception using errcode='40001',message='School assignments changed. Refresh the store and try again.';
  end if;

  select m into member from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active';
  if member is null or p_actor is null then
    raise exception using errcode='42501',message='An active Uniform & Book Store assignment is required.';
  end if;

  perform 1 from public.academyos_invitations i
  where i.workspace_id=p_workspace and i.member_id=p_member
    and i.user_id=p_actor and i.email=lower(member->>'email') and i.status='accepted' for share;
  linked:=found;

  if not coalesce((linked and member->>'role'='Uniform & Book Store') or (
    (linked or school.owner_id=p_actor) and exists (
      select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
      where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Uniform & Book Store'
    )
  ),false) then
    raise exception using errcode='42501',message='An active Uniform & Book Store assignment is required.';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member))
  );
end;
$$;

create function public.academyos_read_uniform_book_store(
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
    select id,category,name,sizes,revision from public.academyos_uniform_book_store_items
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

create function public.academyos_save_uniform_book_store_item(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
  p_id uuid,p_expected integer,p_category text,p_name text,p_sizes jsonb,p_archive boolean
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
    )) then
    raise exception using errcode='22023',message='Check the item name, category, sizes and stock counts.';
  end if;

  if p_expected=0 then
    insert into public.academyos_uniform_book_store_items(id,workspace_id,campus_id,category,name,sizes,updated_by)
    values(p_id,p_workspace,p_campus,p_category,p_name,p_sizes,p_actor) on conflict(id) do nothing;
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
      and item.name=p_name and item.sizes=p_sizes)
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
    archived_at=case when p_archive then clock_timestamp() end,
    revision=item.revision+1,updated_by=p_actor,updated_at=clock_timestamp()
  where id=item.id;
end;
$$;

revoke all on function public.academyos_valid_uniform_book_store_sizes(text,jsonb),
  public.academyos_uniform_book_store_campuses(uuid,integer,uuid,text),
  public.academyos_read_uniform_book_store(uuid,integer,uuid,text,text,text,integer),
  public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_uniform_book_store(uuid,integer,uuid,text,text,text,integer),
  public.academyos_save_uniform_book_store_item(uuid,integer,uuid,text,text,uuid,integer,text,text,jsonb,boolean)
  to service_role;

notify pgrst,'reload schema';
commit;
