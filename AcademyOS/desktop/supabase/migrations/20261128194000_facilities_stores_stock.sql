begin;

create table public.academyos_stores_items (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 code text not null check(length(btrim(code)) between 1 and 48),
 name text not null check(length(btrim(name)) between 1 and 100),
 category text not null check(category in ('stationery','cleaning','uniforms','other')),
 unit text not null check(length(btrim(unit)) between 1 and 24),
 quantity integer not null default 0 check(quantity between 0 and 1000000000),
 minimum integer not null check(minimum between 0 and 1000000000),
 revision integer not null default 1 check(revision>0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique(workspace_id,campus_id,id)
);
create unique index academyos_stores_item_code on public.academyos_stores_items(workspace_id,campus_id,lower(btrim(code)));
create index academyos_stores_item_list on public.academyos_stores_items(workspace_id,campus_id,lower(name),id);

create table public.academyos_stores_movements (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 item_id uuid not null,
 kind text not null check(kind in ('receive','issue','count')),
 quantity integer not null check(quantity between 0 and 1000000000),
 delta integer not null,
 balance_after integer not null check(balance_after between 0 and 1000000000),
 item_revision integer not null check(item_revision>0),
 occurred_on date not null,
 note text not null check(length(btrim(note)) between 1 and 240),
 actor_id uuid references auth.users(id) on delete set null,
 actor_member_id text not null,
 actor_name text not null,
 created_at timestamptz not null default now(),
 check((kind='receive' and quantity>0 and delta=quantity) or (kind='issue' and quantity>0 and delta=-quantity)
  or (kind='count' and balance_after=quantity)),
 check(balance_after::bigint-delta between 0 and 1000000000),
 unique(workspace_id,item_id,item_revision),
 foreign key(workspace_id,campus_id,item_id) references public.academyos_stores_items(workspace_id,campus_id,id) on delete cascade
);
create index academyos_stores_history on public.academyos_stores_movements(workspace_id,campus_id,created_at desc,id);
create index academyos_stores_item_history on public.academyos_stores_movements(workspace_id,item_id,item_revision desc);

alter table public.academyos_stores_items enable row level security;
alter table public.academyos_stores_movements enable row level security;
-- Records are exposed only through role-checked server routes. No browser role gets table or RPC access.
revoke all on public.academyos_stores_items,public.academyos_stores_movements from public,anon,authenticated,service_role;
grant select,insert,update(name,minimum,quantity,revision,updated_by,updated_at) on public.academyos_stores_items to service_role;
-- Movement history is append-only, including for the application service role.
grant select,insert on public.academyos_stores_movements to service_role;

create function public.academyos_read_stores(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_campus text,p_item uuid,
 p_filter text,p_query text,p_page integer,p_today date
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the stock ledger.'; end if;
 if p_view is null or p_view not in ('stock','history','summary') or (p_view='summary')<>(p_member is null)
  or p_filter is null or p_filter not in ('all','low','out') or p_page is null or p_page<0 or p_page>10000
  or p_query is null or length(p_query)>100 or (p_view='summary' and p_item is not null) then
  raise exception using errcode='22023',message='Choose a valid stock ledger view.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name,c.id),'[]'),
  coalesce(array_agg(c.id),array[]::text[]) into campuses,campus_ids
 from public.academyos_facilities_campuses(school,p_member,case when p_view='summary' then 'summary' else 'facilities' end) c;
 if p_campus is not null and not(p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;
 if p_item is not null and not exists(select 1 from public.academyos_stores_items i
  where i.id=p_item and i.workspace_id=p_workspace and i.campus_id=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose an item at an assigned campus.';
 end if;

 if p_view='summary' then
  select coalesce(jsonb_agg(jsonb_build_object('campusId',c.id,'items',s.items,'lowStock',s.low_stock,'outOfStock',s.out_of_stock)
   order by c.name,c.id),'[]') into records
  from jsonb_to_recordset(campuses) c(id text,name text) cross join lateral (
   select count(*) items,count(*) filter(where i.quantity<i.minimum) low_stock,
    count(*) filter(where i.quantity=0) out_of_stock from public.academyos_stores_items i
    where i.workspace_id=p_workspace and i.campus_id=c.id
  ) s where p_campus is null or p_campus=c.id;
 elsif p_view='stock' then
  with visible as (
   select i.* from public.academyos_stores_items i where i.workspace_id=p_workspace and i.campus_id=any(campus_ids)
    and (p_campus is null or i.campus_id=p_campus) and (p_item is null or i.id=p_item)
    and (p_filter='all' or (p_filter='low' and i.quantity<i.minimum) or (p_filter='out' and i.quantity=0))
    and (p_query='' or strpos(lower(concat_ws(' ',i.name,i.code,i.category)),lower(p_query))>0)
   order by lower(i.name),i.id limit 21 offset p_page::bigint*20
  ), numbered as (select *,row_number() over(order by lower(name),id) n from visible)
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'campusId',i.campus_id,'code',i.code,'name',i.name,
   'category',i.category,'unit',i.unit,'quantity',i.quantity,'minimum',i.minimum,'revision',i.revision)
   order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered i;
 else
  with visible as (
   select m.*,i.name,i.code,i.unit from public.academyos_stores_movements m join public.academyos_stores_items i
    on i.workspace_id=m.workspace_id and i.campus_id=m.campus_id and i.id=m.item_id
   where m.workspace_id=p_workspace and m.campus_id=any(campus_ids)
    and (p_campus is null or m.campus_id=p_campus) and (p_item is null or m.item_id=p_item)
    and (p_query='' or strpos(lower(concat_ws(' ',i.name,i.code,m.note,m.actor_name)),lower(p_query))>0)
   order by m.created_at desc,m.item_revision desc,m.id limit 21 offset p_page::bigint*20
  ), numbered as (select *,row_number() over(order by created_at desc,item_revision desc,id) n from visible)
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'itemId',m.item_id,'campusId',m.campus_id,'code',m.code,
   'name',m.name,'unit',m.unit,'kind',m.kind,'quantity',m.quantity,'delta',m.delta,'balanceAfter',m.balance_after,
   'occurredOn',m.occurred_on,'note',m.note,'recordedAt',m.created_at,'recordedBy',m.actor_name)
   order by n) filter(where n<=20),'[]'),count(*)>20 into records,has_more from numbered m;
 end if;
 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_stores(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb,p_today date
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 item public.academyos_stores_items;
 movement public.academyos_stores_movements;
 campus text;
 item_key uuid;
 expected integer:=(p_values->>'revision')::integer;
 amount integer:=(p_values->>'quantity')::integer;
 minimum_value integer:=(p_values->>'minimum')::integer;
 name_value text:=p_values->>'name';
 code_value text:=p_values->>'code';
 category_value text:=p_values->>'category';
 unit_value text:=p_values->>'unit';
 note_value text:=p_values->>'note';
 date_value date:=(p_values->>'occurredOn')::date;
 after_value bigint;
 actor_name_value text;
begin
 -- Serialize stock writes with campus/role-configuration changes and recheck the authorized revision.
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the stock ledger.'; end if;
 if p_member is null or p_actor is null or p_action is null or p_action not in ('register','edit','receive','issue','count') then
  raise exception using errcode='22023',message='Choose a valid stock action.';
 end if;
 if p_action='register' then
  campus:=p_values->>'campusId';
 else
  item_key:=case when p_action='edit' then p_id else (p_values->>'itemId')::uuid end;
  select * into item from public.academyos_stores_items i where i.workspace_id=p_workspace and i.id=item_key for update;
  campus:=item.campus_id;
 end if;
 if campus is null or not exists(select 1 from public.academyos_facilities_campuses(school,p_member,'facilities') c where c.id=campus) then
  raise exception using errcode='22023',message='Choose an item at an assigned campus.';
 end if;

 if p_action='register' then
  insert into public.academyos_stores_items(id,workspace_id,campus_id,code,name,category,unit,minimum,created_by,updated_by)
   values(p_id,p_workspace,campus,code_value,name_value,category_value,unit_value,minimum_value,p_actor,p_actor) on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_stores_items i where i.id=p_id and i.workspace_id=p_workspace
   and i.created_by=p_actor and (i.campus_id,i.code,i.name,i.category,i.unit,i.minimum)
    is not distinct from (campus,code_value,name_value,category_value,unit_value,minimum_value)) then raise unique_violation; end if;
  return;
 elsif p_action='edit' then
  if (item.name,item.minimum) is not distinct from (name_value,minimum_value) then return; end if;
  if item.revision is distinct from expected then
   raise exception using errcode='40001',message='This item changed. Close this form and reload the stock ledger.';
  end if;
  update public.academyos_stores_items set name=name_value,minimum=minimum_value,revision=revision+1,updated_by=p_actor,updated_at=now()
   where workspace_id=p_workspace and id=p_id;
  return;
 end if;

 -- The client keeps the same movement ID when retrying a request. Never post the same entry twice.
 select * into movement from public.academyos_stores_movements m where m.id=p_id;
 if found then
  if (movement.workspace_id,movement.item_id,movement.kind,movement.quantity,movement.occurred_on,movement.note,
    movement.actor_id,movement.actor_member_id,movement.item_revision)
   is not distinct from (p_workspace,item.id,p_action,amount,date_value,note_value,p_actor,p_member,expected) then return; end if;
  raise unique_violation;
 end if;
 if item.revision is distinct from expected then
  raise exception using errcode='40001',message='Stock changed since you opened this form. Close it and reload the stock ledger.';
 end if;
 if not coalesce(amount between 0 and 1000000000 and (p_action='count' or amount>0)
  and date_value<=p_today and (p_action<>'count' or date_value=p_today),false) then
  raise exception using errcode='22023',message='Use a whole-unit quantity and a date on or before today. Stock counts must be dated today.';
 end if;
 after_value:=case when p_action='count' then amount::bigint
  when p_action='receive' then item.quantity::bigint+amount else item.quantity::bigint-amount end;
 if after_value<0 then raise exception using errcode='22023',message='There is not enough stock for this issue.'; end if;
 if after_value>1000000000 then raise exception using errcode='22023',message='The resulting stock quantity is too large.'; end if;
 select m->>'name' into actor_name_value from jsonb_array_elements(coalesce(school->'members','[]')) m where m->>'id'=p_member limit 1;
 insert into public.academyos_stores_movements(id,workspace_id,campus_id,item_id,kind,quantity,delta,balance_after,item_revision,
  occurred_on,note,actor_id,actor_member_id,actor_name)
 values(p_id,p_workspace,campus,item.id,p_action,amount,after_value-item.quantity,after_value,expected,
  date_value,note_value,p_actor,p_member,coalesce(actor_name_value,'Facilities staff'));
 update public.academyos_stores_items set quantity=after_value,revision=revision+1,updated_by=p_actor,updated_at=now()
  where workspace_id=p_workspace and id=item.id;
end;
$$;

revoke execute on function public.academyos_read_stores(uuid,integer,text,text,text,uuid,text,text,integer,date),
 public.academyos_write_stores(uuid,integer,uuid,text,text,uuid,jsonb,date) from public,anon,authenticated;
grant execute on function public.academyos_read_stores(uuid,integer,text,text,text,uuid,text,text,integer,date),
 public.academyos_write_stores(uuid,integer,uuid,text,text,uuid,jsonb,date) to service_role;

notify pgrst,'reload schema';
commit;
