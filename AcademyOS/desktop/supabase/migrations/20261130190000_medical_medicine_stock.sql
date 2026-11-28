begin;

create table public.academyos_medicines (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check(length(campus_id) between 1 and 64),
 name text not null check(length(btrim(name)) between 1 and 100),
 unit text not null check(length(btrim(unit)) between 1 and 32),
 minimum integer not null check(minimum between 0 and 1000000000),
 revision integer not null default 1 check(revision>0),
 created_by uuid not null,
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 unique(workspace_id,campus_id,id)
);
create unique index academyos_medicine_name on public.academyos_medicines(
 workspace_id,campus_id,lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))
);

create table public.academyos_medicine_batches (
 id uuid primary key,
 workspace_id uuid not null,
 campus_id text not null,
 medicine_id uuid not null,
 batch_code text not null check(length(btrim(batch_code)) between 1 and 64),
 quantity integer not null check(quantity between 0 and 1000000000),
 expires_on date not null check(isfinite(expires_on) and expires_on between date '0001-01-01' and date '9999-12-31'),
 revision integer not null default 1 check(revision>0),
 created_by uuid not null,
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(workspace_id,campus_id,medicine_id) references public.academyos_medicines(workspace_id,campus_id,id) on delete cascade
);
create unique index academyos_medicine_batch_code on public.academyos_medicine_batches(
 workspace_id,campus_id,medicine_id,lower(btrim(batch_code))
);
create index academyos_medicine_batch_expiry on public.academyos_medicine_batches(workspace_id,campus_id,medicine_id,expires_on,id);

alter table public.academyos_medicines enable row level security;
alter table public.academyos_medicine_batches enable row level security;
revoke all on public.academyos_medicines,public.academyos_medicine_batches from public,anon,authenticated,service_role;

create function public.academyos_read_medicine_stock(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_medicine uuid,
 p_filter text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 campus_ids text[];
 today date;
 records jsonb;
 counts jsonb;
 has_more boolean;
begin
 if p_filter is null or p_filter not in ('all','low','expiring','expired') or p_query is null or length(p_query)>100
  or p_page is null or p_page not between 0 and 10000 or (p_medicine is not null and p_campus is null) then
  raise exception using errcode='22023',message='Choose a valid medicine stock view.';
 end if;

 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 select array(select public.academyos_approval_campuses(school,p_member)) into campus_ids;
 if p_campus is not null and (p_campus=any(campus_ids)) is not true then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 today := (statement_timestamp() at time zone coalesce(
  (select name from pg_timezone_names where name=school->'school'->>'timezone'),'UTC'
 ))::date;

 if p_medicine is not null then
  if not exists(select 1 from public.academyos_medicines
   where workspace_id=p_workspace and campus_id=p_campus and id=p_medicine) then
   raise exception using errcode='42501',message='Choose a medicine at one of your assigned campuses.';
  end if;
  with page as materialized (
   select id,batch_code,quantity,expires_on,revision from public.academyos_medicine_batches
   where workspace_id=p_workspace and campus_id=p_campus and medicine_id=p_medicine
   order by expires_on,id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by expires_on,id) n from page
  )
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'code',batch_code,'quantity',quantity,'expiresOn',expires_on,'revision',revision,
   'status',case when expires_on<today then 'expired' when expires_on<=today+30 then 'expiring' else 'current' end
  ) order by n) filter(where n<=20),'[]'::jsonb),count(*)>20 into records,has_more from numbered;
  return jsonb_build_object('records',records,'hasMore',has_more,'today',today);
 end if;

 -- Count only unexpired batches toward replenishment, and only stock on hand toward expiry flags.
 with stock as materialized (
  select m.id,m.campus_id,m.name,m.unit,m.minimum,m.revision,
   coalesce(sum(b.quantity) filter(where b.expires_on>=today),0) as available,
   count(b.id) filter(where b.quantity>0 and b.expires_on between today and today+30) as expiring,
   count(b.id) filter(where b.quantity>0 and b.expires_on<today) as expired
  from public.academyos_medicines m
  left join public.academyos_medicine_batches b
    on b.workspace_id=m.workspace_id and b.campus_id=m.campus_id and b.medicine_id=m.id
  where m.workspace_id=p_workspace and m.campus_id=any(campus_ids)
    and (p_campus is null or m.campus_id=p_campus) and strpos(lower(m.name),lower(btrim(p_query)))>0
  group by m.id
 ), counters as (
  select jsonb_build_object('low',count(*) filter(where available=0 or available<minimum),
    'expiring',coalesce(sum(expiring),0),'expired',coalesce(sum(expired),0)) as data from stock
 ), page as materialized (
  select * from stock where p_filter='all' or (p_filter='low' and (available=0 or available<minimum))
   or (p_filter='expiring' and expiring>0) or (p_filter='expired' and expired>0)
  order by lower(name),id limit 21 offset p_page::bigint*20
 ), numbered as (
  select *,row_number() over(order by lower(name),id) n from page
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'campusId',campus_id,'name',name,'unit',unit,
  'minimum',minimum,'revision',revision,'available',available,'expiring',expiring,'expired',expired
 ) order by n) filter(where n<=20),'[]'::jsonb),count(*)>20,(select data from counters)
 into records,has_more,counts from numbered;

 return jsonb_build_object('records',records,'counts',counts,'hasMore',has_more,'today',today);
end;
$$;

create function public.academyos_write_medicine_stock(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_action text,
 p_id uuid,p_medicine uuid,p_expected integer,p_values jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
 school jsonb;
 item_name text:=btrim(p_values->>'name');
 item_unit text:=btrim(p_values->>'unit');
 item_minimum integer;
 code text:=btrim(p_values->>'code');
 counted integer;
 expiry date;
begin
 school := public.academyos_medical_staff_scope(p_workspace,p_revision,p_actor,p_member,'Medical Room');
 if not exists(select 1 from public.academyos_approval_campuses(school,p_member) c(id) where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 if p_id is null or p_action is null or p_action not in ('add_medicine','edit_medicine','add_batch','edit_batch')
  or (p_action in ('edit_medicine','edit_batch')
      and (p_expected is null or p_expected not between 1 and 2147483646)) then
  raise exception using errcode='22023',message='Choose a valid medicine stock action.';
 end if;

 if p_action in ('add_medicine','edit_medicine') then
  item_minimum := (p_values->>'minimum')::integer;
  if item_name is null or length(item_name) not between 1 and 100
   or item_minimum is null or item_minimum not between 0 and 1000000000
   or (p_action='add_medicine' and (item_unit is null or length(item_unit) not between 1 and 32)) then
   raise exception using errcode='22023',message='Enter a medicine name, counting unit and minimum stock.';
  end if;

  if p_action='add_medicine' then
   insert into public.academyos_medicines(id,workspace_id,campus_id,name,unit,minimum,created_by,updated_by)
   values(p_id,p_workspace,p_campus,item_name,item_unit,item_minimum,p_actor,p_actor)
   on conflict(id) do nothing;
   if found or exists(select 1 from public.academyos_medicines m where m.id=p_id and m.workspace_id=p_workspace
     and m.campus_id=p_campus and m.created_by=p_actor and (m.name,m.unit,m.minimum)=(item_name,item_unit,item_minimum))
    then return; end if;
  else
   update public.academyos_medicines set name=item_name,minimum=item_minimum,revision=revision+1,
    updated_by=p_actor,updated_at=clock_timestamp()
   where id=p_id and workspace_id=p_workspace and campus_id=p_campus and revision=p_expected;
   if found then return; end if;
  end if;
 else
  if not exists(select 1 from public.academyos_medicines
    where workspace_id=p_workspace and campus_id=p_campus and id=p_medicine) then
   raise exception using errcode='42501',message='Choose a medicine at one of your assigned campuses.';
  end if;
  counted := (p_values->>'quantity')::integer;
  expiry := (p_values->>'expiresOn')::date;
  if code is null or length(code) not between 1 and 64 or counted is null or counted not between 0 and 1000000000
   or expiry is null or not isfinite(expiry) or expiry not between date '0001-01-01' and date '9999-12-31' then
   raise exception using errcode='22023',message='Enter a batch number, whole-unit quantity and valid expiry date.';
  end if;
  if p_action='add_batch' then
   insert into public.academyos_medicine_batches(
    id,workspace_id,campus_id,medicine_id,batch_code,quantity,expires_on,created_by,updated_by
   ) values(p_id,p_workspace,p_campus,p_medicine,code,counted,expiry,p_actor,p_actor)
   on conflict(id) do nothing;
   if found or exists(select 1 from public.academyos_medicine_batches b where b.id=p_id and b.workspace_id=p_workspace
    and b.campus_id=p_campus and b.medicine_id=p_medicine and b.created_by=p_actor
    and (b.batch_code,b.quantity,b.expires_on)=(code,counted,expiry)) then return; end if;
  else
   update public.academyos_medicine_batches set batch_code=code,quantity=counted,expires_on=expiry,revision=revision+1,
    updated_by=p_actor,updated_at=clock_timestamp()
   where id=p_id and workspace_id=p_workspace and campus_id=p_campus and medicine_id=p_medicine and revision=p_expected;
   if found then return; end if;
  end if;
 end if;

 raise exception using errcode='40001',message='This stock record changed. Refresh the register and try again.';
end;
$$;

revoke all on function public.academyos_read_medicine_stock(uuid,integer,uuid,text,text,uuid,text,text,integer),
 public.academyos_write_medicine_stock(uuid,integer,uuid,text,text,text,uuid,uuid,integer,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_medicine_stock(uuid,integer,uuid,text,text,uuid,text,text,integer),
 public.academyos_write_medicine_stock(uuid,integer,uuid,text,text,text,uuid,uuid,integer,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
