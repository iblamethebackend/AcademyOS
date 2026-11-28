begin;

create table public.academyos_hr_staff_documents (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 member_id text not null check (length(member_id) between 1 and 64),
 kind text not null check (kind in ('contract','verification','certification')),
 title text not null check (length(btrim(title)) between 1 and 100),
 expires_on date not null,
 archived boolean not null default false,
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null
);
create index academyos_hr_staff_documents_member
 on public.academyos_hr_staff_documents(workspace_id,member_id,archived,expires_on,id);
create unique index academyos_hr_staff_documents_active_title
 on public.academyos_hr_staff_documents(workspace_id,member_id,kind,lower(title)) where not archived;

alter table public.academyos_hr_staff_documents enable row level security;
revoke all on public.academyos_hr_staff_documents from public,anon,authenticated,service_role;
grant select,insert,update(kind,title,expires_on,archived,revision,updated_at,updated_by)
 on public.academyos_hr_staff_documents to service_role;

create function public.academyos_read_hr_documents(
 p_workspace uuid,p_revision integer,p_member text,p_staff text,p_day date,p_view text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
 campuses text[];
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload staff documents.'; end if;
 if p_member is null or p_day is null or p_view is null or p_view not in ('reminders','active','archived')
    or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid staff document view.';
 end if;
 campuses:=array(select public.academyos_approval_campuses(config,p_member));
 if p_staff is not null and (
    not exists(select 1 from jsonb_array_elements(config->'members') m where m->>'id'=p_staff)
    or not exists(select 1 from public.academyos_approval_campuses(config,p_staff) c where c=any(campuses))) then
  raise exception using errcode='42501',message='Choose staff at one of your assigned campuses.';
 end if;

 return (
  with staff as (
   select m->>'id' as member_id,m->>'name' as staff_name,m->>'status'='Active' as staff_active,coverage.names
   from jsonb_array_elements(config->'members') m
   cross join lateral (
    select jsonb_agg(c->>'name' order by c->>'name',c->>'id') as names
    from jsonb_array_elements(config->'campuses') c
    where c->>'id'=any(campuses) and (c->>'inChargeId'=m->>'id' or (c->'staffIds') ? (m->>'id'))
   ) coverage
   where coverage.names is not null and (p_staff is null or m->>'id'=p_staff)
  ), records as (
   select d.*,s.staff_name,s.staff_active,s.names,d.expires_on-p_day as days_left
   from staff s join public.academyos_hr_staff_documents d
    on d.workspace_id=p_workspace and d.member_id=s.member_id
  ), coverage as (
   select count(*) filter(where days_left<0) as overdue,count(*) filter(where days_left between 0 and 30) as due_soon
   from records where staff_active and not archived
  ), visible as (
   select *,row_number() over(order by expires_on,id) n from (
    select * from records
    where case when p_view='archived' then archived
     when p_view='reminders' then not archived and staff_active and days_left<=30 else not archived end
    order by expires_on,id limit 21 offset p_page::bigint*20
   ) page
  )
  select jsonb_build_object('assigned',cardinality(campuses)>0,'overdue',overdue,'dueSoon',due_soon,
   'hasMore',(select count(*)>20 from visible),
   'records',(select coalesce(jsonb_agg(jsonb_build_object(
     'id',id,'staffId',member_id,'staffName',staff_name,'campuses',names,
     'kind',kind,'title',title,'expiresOn',expires_on,'daysLeft',days_left,'archived',archived,'revision',revision
   ) order by n) filter(where n<=20),'[]') from visible))
  from coverage
 );
end;
$$;

create function public.academyos_write_hr_document(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_staff text,p_id uuid,p_kind text,
 p_title text,p_expiry date,p_archived boolean,p_document_revision integer
) returns void language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
 existing public.academyos_hr_staff_documents%rowtype;
begin
 select configuration into config from public.academyos_workspaces
 where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload staff documents.'; end if;
 if p_actor is null or p_member is null or p_staff is null
    or not exists(select 1 from jsonb_array_elements(config->'members') m where m->>'id'=p_staff)
    or not exists(select 1 from public.academyos_approval_campuses(config,p_member) mine
      join public.academyos_approval_campuses(config,p_staff) theirs on mine=theirs) then
  raise exception using errcode='42501',message='Choose staff at one of your assigned campuses.';
 end if;
 if p_id is null or p_kind is null or p_kind not in ('contract','verification','certification')
    or p_title is null or length(btrim(p_title)) not between 1 and 100 or p_expiry is null or p_archived is null
    or p_document_revision is null or p_document_revision not between 0 and 2147483646 then
  raise exception using errcode='22023',message='Check the document type, name and expiry date.';
 end if;

 select * into existing from public.academyos_hr_staff_documents
 where workspace_id=p_workspace and member_id=p_staff and id=p_id;
 if coalesce(existing.revision,0)<>p_document_revision then
  if existing.revision-1=p_document_revision and existing.updated_by=p_actor and
     (existing.kind,existing.title,existing.expires_on,existing.archived)=(p_kind,btrim(p_title),p_expiry,p_archived) then return; end if;
  raise exception using errcode='40001',message='This document changed. Reload it before saving.';
 end if;
 if existing.id is null then
  insert into public.academyos_hr_staff_documents(id,workspace_id,member_id,kind,title,expires_on,archived,updated_by)
  values(p_id,p_workspace,p_staff,p_kind,btrim(p_title),p_expiry,p_archived,p_actor);
 else
  update public.academyos_hr_staff_documents set kind=p_kind,title=btrim(p_title),expires_on=p_expiry,
   archived=p_archived,revision=existing.revision+1,updated_at=now(),updated_by=p_actor
  where id=p_id and workspace_id=p_workspace and member_id=p_staff;
 end if;
end;
$$;

revoke execute on function public.academyos_read_hr_documents(uuid,integer,text,text,date,text,integer),
 public.academyos_write_hr_document(uuid,integer,uuid,text,text,uuid,text,text,date,boolean,integer) from public,anon,authenticated;
grant execute on function public.academyos_read_hr_documents(uuid,integer,text,text,date,text,integer),
 public.academyos_write_hr_document(uuid,integer,uuid,text,text,uuid,text,text,date,boolean,integer) to service_role;

notify pgrst,'reload schema';
commit;
