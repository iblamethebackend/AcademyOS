begin;

create table public.academyos_custom_department_records (
  id uuid primary key,
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  department_id text not null check (length(department_id) between 1 and 64),
  campus_id text not null check (length(campus_id) between 1 and 64),
  tool text not null check (tool in ('register','requests')),
  title text not null check (length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
  reference text not null default '' check (length(reference)<=80 and reference !~ '[[:cntrl:]]'),
  notes text not null default '' check (length(notes)<=1200),
  status text not null,
  due_on date check (due_on between date '1900-01-01' and date '2100-12-31'),
  revision integer not null default 1 check (revision>0),
  updated_by uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  check ((tool='register' and status in ('active','archived') and due_on is null)
      or (tool='requests' and status in ('new','in_progress','resolved','cancelled')))
);
create index academyos_custom_department_records_recent
  on public.academyos_custom_department_records(workspace_id,department_id,campus_id,tool,updated_at desc,id);

alter table public.academyos_custom_department_records enable row level security;
revoke all on public.academyos_custom_department_records from public,anon,authenticated,service_role;

-- Disabling tools keeps their records. Removing a campus or changing the department type would strand them.
create function public.academyos_preserve_custom_department_records()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if exists(
    select 1 from public.academyos_custom_department_records r
    where r.workspace_id=old.id and (
      not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'departments','[]')) d
        where d->>'id'=r.department_id and d->>'templateId'='custom')
      or not exists(select 1 from jsonb_array_elements(coalesce(new.configuration->'campuses','[]')) c
        where c->>'id'=r.campus_id)
    )
  ) then
    raise exception using errcode='P0001',message='A custom department or campus with records cannot be removed or change workspace type.';
  end if;
  return new;
end;
$$;
create trigger academyos_preserve_custom_department_records
before update of configuration on public.academyos_workspaces
for each row
when (old.configuration->'departments' is distinct from new.configuration->'departments'
  or old.configuration->'campuses' is distinct from new.configuration->'campuses')
execute function public.academyos_preserve_custom_department_records();

create function public.academyos_custom_department_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  school public.academyos_workspaces;
  member jsonb;
  department jsonb;
  campuses jsonb;
  linked boolean;
begin
  select * into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
  if not found then
    raise exception using errcode='40001',message='School assignments changed. Refresh and try again.';
  end if;

  select m into member from jsonb_array_elements(school.configuration->'members') m
  where m->>'id'=p_member and m->>'status'='Active';
  if member is null or p_actor is null then
    raise exception using errcode='42501',message='An active department assignment is required.';
  end if;

  perform 1 from public.academyos_invitations i
  where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_actor
    and i.email=lower(member->>'email') and i.status='accepted' for share;
  linked:=found;
  if not coalesce((linked and member->>'role'<>'School Admin' and p_actor<>school.owner_id) or (
    (linked or p_actor=school.owner_id) and exists(
      select 1 from jsonb_array_elements(coalesce(school.configuration->'roleAssignments','[]')) a
      where a->>'memberId'=p_member and a->>'userId'=p_actor::text and a->'roles' ? 'Department staff'
    )
  ),false) then
    raise exception using errcode='42501',message='An active department staff assignment is required.';
  end if;

  select d into department from jsonb_array_elements(school.configuration->'departments') d
    where d->>'id'=member->>'departmentId' and d->>'templateId'='custom'
      and jsonb_typeof(d->'customTools')='object' and (d->'customTools') ?| array['register','requests'];
  if department is null then
    raise exception using errcode='42501',message='Ask School Admin to assign you to a custom department with tools enabled.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
    into campuses from jsonb_array_elements(school.configuration->'campuses') c
    where c->>'id' in (select public.academyos_approval_campuses(school.configuration,p_member));
  return jsonb_build_object('departmentId',department->>'id','department',department->>'name',
    'tools',department->'customTools','campuses',campuses);
end;
$$;

create function public.academyos_read_custom_department(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  campus text:=coalesce(p_campus,scope->'campuses'->0->>'id');
  tool_key text:=coalesce(p_tool,case when (scope->'tools') ? 'register' then 'register' else 'requests' end);
  record_list jsonb;
  counts jsonb;
  has_more boolean;
begin
  if p_campus is not null and not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if tool_key not in ('register','requests') or not ((scope->'tools') ? tool_key) then
    raise exception using errcode='42501',message='This tool is not enabled for your department.';
  end if;
  if p_query is null or length(p_query)>100 or p_page is null or p_page not between 0 and 100000 then
    raise exception using errcode='22023',message='Choose a valid search and page.';
  end if;

  with page as (
    select r.id,r.title,r.reference,r.notes,r.status,r.due_on as "dueOn",r.revision,r.updated_at
    from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus and r.tool=tool_key
      and (p_query='' or strpos(lower(r.title),lower(p_query))>0 or strpos(lower(r.reference),lower(p_query))>0)
    order by r.updated_at desc,r.id limit 25 offset p_page*24
  ), ranked as (
    select page.*,row_number() over(order by updated_at desc,id) as position from page
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)-'position'-'updated_at' order by position) filter(where position<=24),'[]'),count(*)>24
  into record_list,has_more from ranked;

  select jsonb_build_object(
    'active',count(*) filter(where r.tool='register' and r.status='active' and (scope->'tools') ? 'register'),
    'open',count(*) filter(where r.tool='requests' and r.status in ('new','in_progress') and (scope->'tools') ? 'requests')
  ) into counts from public.academyos_custom_department_records r
    where r.workspace_id=p_workspace and r.department_id=department and r.campus_id=campus;

  return (scope-'departmentId')||jsonb_build_object('campusId',campus,'tool',tool_key,
    'records',record_list,'hasMore',has_more,'counts',counts);
end;
$$;

create function public.academyos_save_custom_department_record(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_tool text,
  p_id uuid,p_expected integer,p_title text,p_reference text,p_notes text,p_status text,p_due_on date
) returns void language plpgsql security definer set search_path=''
as $$
declare
  scope jsonb:=public.academyos_custom_department_scope(p_workspace,p_revision,p_actor,p_member);
  department text:=scope->>'departmentId';
  current_record public.academyos_custom_department_records;
begin
  if not exists(select 1 from jsonb_array_elements(scope->'campuses') c where c->>'id'=p_campus) then
    raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  if p_tool is null or p_tool not in ('register','requests') or not ((scope->'tools') ? p_tool) then
    raise exception using errcode='42501',message='This tool is not enabled for your department.';
  end if;
  if p_id is null or p_expected is null or p_expected not between 0 and 2147483646
    or p_title is null or length(btrim(p_title)) not between 1 and 120 or p_title ~ '[[:cntrl:]]'
    or p_reference is null or length(p_reference)>80 or p_reference ~ '[[:cntrl:]]'
    or p_notes is null or length(p_notes)>1200 or p_status is null
    or (p_tool='register' and (p_status not in ('active','archived') or p_due_on is not null))
    or (p_tool='requests' and p_status not in ('new','in_progress','resolved','cancelled'))
    or (p_due_on is not null and p_due_on not between date '1900-01-01' and date '2100-12-31') then
    raise exception using errcode='22023',message='Check the record title, status and due date.';
  end if;

  select * into current_record from public.academyos_custom_department_records
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool=p_tool for update;
  if found and current_record.revision=p_expected+1 and current_record.updated_by=p_actor
    and current_record.title=btrim(p_title) and current_record.reference=btrim(p_reference) and current_record.notes=p_notes
    and current_record.status=p_status and current_record.due_on is not distinct from p_due_on then return; end if;
  if (current_record.id is null and p_expected<>0) or (current_record.id is not null and current_record.revision<>p_expected) then
    raise exception using errcode='40001',message='This record changed. Refresh and try again.';
  end if;

  if p_expected=0 then
    insert into public.academyos_custom_department_records(
      id,workspace_id,department_id,campus_id,tool,title,reference,notes,status,due_on,updated_by
    ) values(p_id,p_workspace,department,p_campus,p_tool,btrim(p_title),btrim(p_reference),p_notes,p_status,p_due_on,p_actor)
    on conflict(id) do nothing;
    if not found then raise exception using errcode='40001',message='This record changed. Refresh and try again.'; end if;
  else
    update public.academyos_custom_department_records set title=btrim(p_title),reference=btrim(p_reference),
      notes=p_notes,status=p_status,due_on=p_due_on,revision=revision+1,updated_at=clock_timestamp(),updated_by=p_actor
    where id=p_id and workspace_id=p_workspace and department_id=department and campus_id=p_campus and tool=p_tool;
  end if;
end;
$$;

create function public.academyos_custom_department_locks(p_workspace uuid,p_actor uuid)
returns jsonb language sql security definer set search_path=''
as $$
  select coalesce(jsonb_agg(distinct r.department_id),'[]')
  from public.academyos_custom_department_records r
  where r.workspace_id=p_workspace and exists(
    select 1 from public.academyos_workspaces w where w.id=p_workspace and w.owner_id=p_actor
  );
$$;

revoke all on function public.academyos_preserve_custom_department_records(),
  public.academyos_custom_department_locks(uuid,uuid),
  public.academyos_custom_department_scope(uuid,integer,uuid,text),
  public.academyos_read_custom_department(uuid,integer,uuid,text,text,text,text,integer),
  public.academyos_save_custom_department_record(uuid,integer,uuid,text,text,text,uuid,integer,text,text,text,text,date)
from public,anon,authenticated,service_role;
grant execute on function public.academyos_custom_department_locks(uuid,uuid),
  public.academyos_read_custom_department(uuid,integer,uuid,text,text,text,text,integer),
  public.academyos_save_custom_department_record(uuid,integer,uuid,text,text,text,uuid,integer,text,text,text,text,date)
to service_role;

notify pgrst,'reload schema';
commit;
