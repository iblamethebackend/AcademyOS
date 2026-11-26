begin;

create table public.academyos_department_assets (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 department_key text not null,
 campus_id text not null check (length(campus_id) between 1 and 64),
 code text not null check (length(btrim(code)) between 1 and 48),
 name text not null check (length(btrim(name)) between 1 and 100),
 category text not null check (length(btrim(category)) between 1 and 40),
 location text not null default '' check (length(location)<=100),
 condition text not null check (condition in ('good','worn','needs_repair')),
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 unique (workspace_id,department_key,id)
);
create unique index academyos_department_asset_code on public.academyos_department_assets(workspace_id,department_key,lower(code));
create index academyos_department_assets_campus on public.academyos_department_assets(workspace_id,department_key,campus_id,lower(name),id);

create table public.academyos_department_asset_loans (
 id uuid primary key,
 workspace_id uuid not null,
 department_key text not null,
 asset_id uuid not null,
 asset_name text not null,
 asset_code text not null,
 borrower_kind text not null check (borrower_kind in ('student','staff')),
 borrower_id text not null check (length(borrower_id) between 1 and 64),
 borrower_name text not null,
 issued_on date not null,
 due_on date not null check (due_on>=issued_on),
 condition_out text not null check (condition_out in ('good','worn')),
 issued_by uuid references auth.users(id) on delete set null,
 issued_at timestamptz not null default now(),
 returned_on date check (returned_on>=issued_on),
 condition_in text check (condition_in in ('good','worn','needs_repair')),
 return_note text check (length(return_note)<=240),
 returned_by uuid references auth.users(id) on delete set null,
 returned_at timestamptz,
 check ((returned_on is null)=(condition_in is null) and (returned_on is null)=(returned_at is null)),
 check (condition_in is distinct from 'needs_repair' or coalesce(length(btrim(return_note)),0)>0),
 foreign key (workspace_id,department_key,asset_id)
  references public.academyos_department_assets(workspace_id,department_key,id) on delete cascade
);
create unique index academyos_department_asset_one_open_loan on public.academyos_department_asset_loans(asset_id) where returned_on is null;
create index academyos_department_asset_loans_due on public.academyos_department_asset_loans(workspace_id,department_key,due_on,id) where returned_on is null;
create index academyos_department_asset_loans_returned on public.academyos_department_asset_loans(workspace_id,department_key,returned_on desc,id) where returned_on is not null;
create index academyos_department_asset_last_return on public.academyos_department_asset_loans(asset_id,returned_at desc,id) where returned_on is not null;

create table public.academyos_department_asset_condition_log (
 id uuid primary key,
 workspace_id uuid not null,
 department_key text not null,
 asset_id uuid not null,
 condition_before text not null check (condition_before in ('good','worn','needs_repair')),
 condition_after text not null check (condition_after in ('good','worn','needs_repair')),
 note text not null check (length(btrim(note)) between 1 and 240),
 recorded_on date not null,
 recorded_by uuid references auth.users(id) on delete set null,
 recorded_at timestamptz not null default now(),
 foreign key (workspace_id,department_key,asset_id)
  references public.academyos_department_assets(workspace_id,department_key,id) on delete cascade
);
create index academyos_department_asset_condition_history on public.academyos_department_asset_condition_log(workspace_id,department_key,asset_id,recorded_at desc,id);

alter table public.academyos_department_assets enable row level security;
alter table public.academyos_department_asset_loans enable row level security;
alter table public.academyos_department_asset_condition_log enable row level security;
revoke all on public.academyos_department_assets, public.academyos_department_asset_loans,
 public.academyos_department_asset_condition_log from public,anon,authenticated;
grant select,insert,update(code,name,category,location,condition,revision,updated_by,updated_at) on public.academyos_department_assets to service_role;
grant select,insert,update(returned_on,condition_in,return_note,returned_by,returned_at) on public.academyos_department_asset_loans to service_role;
grant select,insert on public.academyos_department_asset_condition_log to service_role;

create function public.academyos_department_asset_borrowers(p_config jsonb,p_campus text,p_kind text,p_query text,p_id text)
returns table(id text,name text,reference text) language sql stable security invoker set search_path=''
as $$
 select person->>'id',person->>'name',case when p_kind='student' then coalesce(person->>'admissionNo','') else coalesce(person->>'role','') end
 from jsonb_array_elements(case when p_kind='student' then p_config->'students' else p_config->'members' end) person
 where (p_id is null or person->>'id'=p_id) and (p_query='' or
   strpos(lower(person->>'name'),lower(p_query))>0 or
   (p_kind='student' and strpos(lower(coalesce(person->>'admissionNo','')),lower(p_query))>0))
  and case p_kind
   when 'student' then public.academyos_certificate_campus(p_config,person->>'id')->>'id'=p_campus
   when 'staff' then person->>'status'='Active' and exists(
    select 1 from jsonb_array_elements(p_config->'campuses') c where c->>'id'=p_campus
     and (c->>'inChargeId'=person->>'id' or (c->'staffIds') ? (person->>'id'))
   )
   else false
  end
 order by lower(person->>'name'),person->>'id' limit 25;
$$;

create function public.academyos_read_department_assets(
 p_workspace uuid,p_config_revision integer,p_department text,p_member text,p_view text,p_page integer,p_query text,
 p_today date,p_campus text,p_kind text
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
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_config_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the asset register.'; end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='borrowers' then
  select coalesce(jsonb_agg(to_jsonb(b) order by lower(b.name),b.id),'[]') into records
   from public.academyos_department_asset_borrowers(school,p_campus,p_kind,p_query,null) b;
 elsif p_view in ('assets','repairs') then
  with visible as (
   select a.*,l.id is not null as on_loan
   from public.academyos_department_assets a
   left join public.academyos_department_asset_loans l on l.asset_id=a.id and l.returned_on is null
   where a.workspace_id=p_workspace and a.department_key=p_department and a.campus_id=any(campus_ids)
    and (p_campus is null or a.campus_id=p_campus) and (p_view='assets' or a.condition='needs_repair')
    and (p_query='' or strpos(lower(a.name),lower(p_query))>0 or strpos(lower(a.code),lower(p_query))>0)
   order by lower(a.name),a.id limit 21 offset p_page::bigint*20
  ), page as (
   select *,row_number() over(order by lower(name),id) as position from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'campusId',a.campus_id,'name',a.name,'code',a.code,'category',a.category,
   'location',a.location,'condition',a.condition,'onLoan',a.on_loan,'revision',a.revision,
   'conditionNote',case when l.returned_at is not null then l.return_note else c.note end) order by a.position) filter(where a.position<=20),'[]'),count(*)>20 into records,has_more
  from page a
  left join lateral (
   select note,recorded_at from public.academyos_department_asset_condition_log c where c.workspace_id=p_workspace
    and c.department_key=p_department and c.asset_id=a.id order by c.recorded_at desc,c.id desc limit 1
  ) c on true
  left join lateral (
   select return_note,returned_at from public.academyos_department_asset_loans l where l.workspace_id=p_workspace
    and l.department_key=p_department and l.asset_id=a.id and l.returned_on is not null
    order by l.returned_at desc,l.id desc limit 1
  ) l on c.recorded_at is null or l.returned_at>=c.recorded_at;
 else
  with visible as (
   select l.*,a.campus_id,case when p_view='returns' then p_today-l.returned_on else l.due_on-p_today end as sort_date
   from public.academyos_department_asset_loans l
   join public.academyos_department_assets a on a.workspace_id=l.workspace_id and a.department_key=l.department_key and a.id=l.asset_id
   where l.workspace_id=p_workspace and l.department_key=p_department and a.campus_id=any(campus_ids)
    and (p_campus is null or a.campus_id=p_campus)
    and ((p_view='returns')=(l.returned_on is not null))
    and (p_view<>'overdue' or l.due_on<p_today)
    and (p_query='' or strpos(lower(l.borrower_name),lower(p_query))>0 or
     strpos(lower(l.asset_name),lower(p_query))>0 or strpos(lower(l.asset_code),lower(p_query))>0)
   order by sort_date asc,l.id limit 21 offset p_page::bigint*20
  ), page as (
   select *,row_number() over(order by sort_date,id) as position from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'campusId',l.campus_id,'name',l.asset_name,'code',l.asset_code,
   'borrowerKind',l.borrower_kind,'borrowerName',l.borrower_name,'issuedOn',l.issued_on,'dueOn',l.due_on,
   'conditionOut',l.condition_out,'returnedOn',l.returned_on,'conditionIn',l.condition_in,'returnNote',l.return_note,
   'overdue',l.returned_on is null and l.due_on<p_today) order by l.position) filter(where l.position<=20),'[]'),count(*)>20
  into records,has_more from page l;
 end if;

 return jsonb_build_object('records',records,'campuses',campuses,'hasMore',has_more,'today',p_today);
end;
$$;

create function public.academyos_write_department_asset(
 p_workspace uuid,p_config_revision integer,p_department text,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 asset public.academyos_department_assets;
 loan public.academyos_department_asset_loans;
 item_id uuid:=(p_values->>'assetId')::uuid;
 campus text:=p_values->>'campusId';
 name_value text:=p_values->>'name';
 code_value text:=p_values->>'code';
 category_value text:=p_values->>'category';
 location_value text:=coalesce(p_values->>'location','');
 condition_value text:=p_values->>'condition';
 revision_value integer:=(p_values->>'revision')::integer;
 borrower_kind_value text:=p_values->>'borrowerKind';
 borrower_id_value text:=p_values->>'borrowerId';
 borrower_name_value text;
 due_value date:=(p_values->>'dueOn')::date;
 note_value text:=nullif(p_values->>'note','');
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_config_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the asset register.'; end if;

 if p_action<>'add' then
  if p_action='return' then
   select asset_id into item_id from public.academyos_department_asset_loans
    where id=p_id and workspace_id=p_workspace and department_key=p_department;
  elsif p_action='edit' then
   item_id:=p_id;
  end if;
  select * into asset from public.academyos_department_assets
   where id=item_id and workspace_id=p_workspace and department_key=p_department for update;
  if not found then raise exception using errcode='22023',message='Choose an asset in this department.'; end if;
  campus:=asset.campus_id;
 end if;

 if not exists(
  select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=campus
   and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
 ) then raise exception using errcode='22023',message='Choose an asset or campus assigned to you.'; end if;

 if p_action='add' then
  insert into public.academyos_department_assets(id,workspace_id,department_key,campus_id,name,code,category,location,condition,created_by,updated_by)
   values(p_id,p_workspace,p_department,campus,name_value,code_value,category_value,location_value,condition_value,p_actor,p_actor)
   on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_department_assets a where a.id=p_id and a.workspace_id=p_workspace and
   a.department_key=p_department and a.campus_id=campus and a.name=name_value and a.code=code_value and a.category=category_value
   and a.location=location_value and a.condition=condition_value and a.created_by=p_actor) then return; end if;
 elsif p_action='edit' then
  if asset.name=name_value and asset.code=code_value and asset.category=category_value and asset.location=location_value then return; end if;
  if asset.revision is distinct from revision_value then
   raise exception using errcode='40001',message='This asset changed. Reopen it before editing.';
  end if;
  update public.academyos_department_assets set name=name_value,code=code_value,category=category_value,location=location_value,
   revision=revision+1,updated_by=p_actor,updated_at=now() where id=asset.id;
  return;
 elsif p_action='checkout' then
  if exists(select 1 from public.academyos_department_asset_loans l where l.id=p_id and l.workspace_id=p_workspace
   and l.department_key=p_department and l.asset_id=asset.id and l.borrower_kind=borrower_kind_value
   and l.borrower_id=borrower_id_value and l.due_on=due_value and l.issued_by=p_actor) then return; end if;
  if asset.condition='needs_repair' or exists(select 1 from public.academyos_department_asset_loans where asset_id=asset.id and returned_on is null) then
   raise exception using errcode='40001',message='This asset is unavailable. Reload the register.';
  end if;
  if due_value<p_today then raise exception using errcode='22023',message='The due date cannot be in the past.'; end if;
  select b.name into borrower_name_value from public.academyos_department_asset_borrowers(school,campus,borrower_kind_value,'',borrower_id_value) b;
  if borrower_name_value is null then raise exception using errcode='22023',message='Choose a borrower assigned to this asset’s campus.'; end if;
  insert into public.academyos_department_asset_loans(id,workspace_id,department_key,asset_id,asset_name,asset_code,borrower_kind,
   borrower_id,borrower_name,issued_on,due_on,condition_out,issued_by)
   values(p_id,p_workspace,p_department,asset.id,asset.name,asset.code,borrower_kind_value,borrower_id_value,borrower_name_value,
    p_today,due_value,asset.condition,p_actor) on conflict(id) do nothing;
  if found then return; end if;
 elsif p_action='return' then
  select * into loan from public.academyos_department_asset_loans
   where id=p_id and workspace_id=p_workspace and department_key=p_department;
  if loan.returned_on is not null then
   if loan.condition_in=condition_value and loan.return_note is not distinct from note_value then return; end if;
   raise exception using errcode='40001',message='This loan was already returned. Reload the loan register.';
  end if;
  update public.academyos_department_asset_loans set returned_on=p_today,condition_in=condition_value,return_note=note_value,
   returned_by=p_actor,returned_at=now() where id=loan.id;
  update public.academyos_department_assets set condition=condition_value,revision=revision+1,updated_by=p_actor,updated_at=now()
   where id=asset.id;
  return;
 elsif p_action='condition' then
  if exists(select 1 from public.academyos_department_asset_condition_log c where c.id=p_id and c.workspace_id=p_workspace
   and c.department_key=p_department and c.asset_id=asset.id and c.condition_after=condition_value and c.note=note_value
   and c.recorded_by=p_actor) then return; end if;
  if asset.revision is distinct from revision_value or exists(
   select 1 from public.academyos_department_asset_loans where asset_id=asset.id and returned_on is null
  ) then raise exception using errcode='40001',message='This asset changed or is on loan. Reload the register.'; end if;
  insert into public.academyos_department_asset_condition_log(id,workspace_id,department_key,asset_id,condition_before,condition_after,note,recorded_on,recorded_by)
   values(p_id,p_workspace,p_department,asset.id,asset.condition,condition_value,note_value,p_today,p_actor) on conflict(id) do nothing;
  if found then
   update public.academyos_department_assets set condition=condition_value,revision=revision+1,updated_by=p_actor,updated_at=now()
    where id=asset.id;
   return;
  end if;
 else
  raise exception using errcode='22023',message='Choose a valid asset action.';
 end if;
 raise exception using errcode='40001',message='This request conflicts with a saved record. Reload the register.';
end;
$$;

revoke all on function public.academyos_department_asset_borrowers(jsonb,text,text,text,text),
 public.academyos_read_department_assets(uuid,integer,text,text,text,integer,text,date,text,text),
 public.academyos_write_department_asset(uuid,integer,text,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_department_asset_borrowers(jsonb,text,text,text,text),
 public.academyos_read_department_assets(uuid,integer,text,text,text,integer,text,date,text,text),
 public.academyos_write_department_asset(uuid,integer,text,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
