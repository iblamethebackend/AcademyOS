begin;

create table public.academyos_pickup_permissions (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 100 and name !~ '[[:cntrl:]]'),
 relationship text not null check (length(btrim(relationship)) between 1 and 60 and relationship !~ '[[:cntrl:]]'),
 expires_on date check (expires_on between date '1900-01-01' and date '2100-12-31'),
 guardian_link_id uuid not null,
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 revoked_by uuid,
 revoked_at timestamptz,
 check ((revoked_at is null)=(revoked_by is null))
);
create index academyos_pickup_active_student
 on public.academyos_pickup_permissions(workspace_id,student_id)
 where revoked_at is null;
alter table public.academyos_pickup_permissions enable row level security;
revoke all on public.academyos_pickup_permissions from public,anon,authenticated,service_role;

create function public.academyos_active_pickup_permissions(p_workspace uuid,p_student text,p_today date)
returns setof public.academyos_pickup_permissions language sql stable set search_path=''
as $$
 select p.*
 from public.academyos_pickup_permissions p
 join public.academyos_family_links l on l.id=p.guardian_link_id and l.workspace_id=p.workspace_id
  and l.student_id=p.student_id and l.user_id=p.created_by
 join auth.users u on u.id=l.user_id and lower(u.email)=l.email and u.email_confirmed_at is not null
 where p.workspace_id=p_workspace and p.student_id=p_student and p.revoked_at is null
  and (p.expires_on is null or p.expires_on>=p_today)
  and l.role='guardian' and l.accepted_at is not null and l.revoked_at is null;
$$;

create function public.academyos_pickup_people(p_workspace uuid,p_student text,p_today date)
returns jsonb language sql stable set search_path=''
as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'name',p.name,'relationship',p.relationship,'expiresOn',p.expires_on
 ) order by lower(p.name),p.id),'[]')
 from public.academyos_active_pickup_permissions(p_workspace,p_student,p_today) p;
$$;

create function public.academyos_read_family_pickup(p_link uuid,p_actor uuid,p_email text,p_revision integer)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 access record;
 today date;
begin
 select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
 today:=public.academyos_ptm_local_now(access.config)::date;
 return jsonb_build_object('today',today,
  'people',public.academyos_pickup_people(access.workspace_id,access.student_id,today));
end;
$$;

create function public.academyos_change_pickup_permission(
 p_link uuid,p_actor uuid,p_email text,p_revision integer,p_id uuid,p_action text,
 p_name text,p_relationship text,p_expires date
) returns void language plpgsql security definer set search_path=''
as $$
declare
 access record;
 saved public.academyos_pickup_permissions;
 today date;
begin
 if p_id is null or p_action is null or p_action not in ('add','revoke') then
  raise exception using errcode='22023',message='Choose a valid pickup permission.';
 end if;
 select * into access from public.academyos_student_leave_guardian_scope(p_link,p_actor,p_email,p_revision);
 -- Serialize additions and revocations for a child, including changes by different guardians.
 perform pg_advisory_xact_lock(hashtextextended('academyos:pickup:'||access.workspace_id::text||':'||access.student_id,0));
 select * into saved from public.academyos_pickup_permissions p where p.id=p_id;

 if p_action='revoke' then
  if saved.id is null or saved.workspace_id<>access.workspace_id or saved.student_id<>access.student_id then
   raise exception using errcode='42501',message='This pickup permission is unavailable for this child.';
  end if;
  update public.academyos_pickup_permissions set revoked_at=clock_timestamp(),revoked_by=p_actor
  where id=p_id and revoked_at is null;
  return;
 end if;

 p_name:=btrim(regexp_replace(p_name,'[[:space:]]+',' ','g'));
 p_relationship:=btrim(regexp_replace(p_relationship,'[[:space:]]+',' ','g'));
 if p_name is null or length(p_name) not between 1 and 100 or p_name ~ '[[:cntrl:]]'
  or p_relationship is null or length(p_relationship) not between 1 and 60 or p_relationship ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter the pickup person’s full name and relationship.';
 end if;
 if saved.id is not null then
  if (saved.workspace_id,saved.student_id,saved.guardian_link_id,saved.created_by,saved.name,saved.relationship,saved.expires_on)
   is not distinct from (access.workspace_id,access.student_id,p_link,p_actor,p_name,p_relationship,p_expires) then return; end if;
  raise exception using errcode='40001',message='This permission changed. Reopen the form and try again.';
 end if;

 today:=public.academyos_ptm_local_now(access.config)::date;
 if p_expires is not null and p_expires not between today and date '2100-12-31' then
  raise exception using errcode='22023',message='Choose an expiry date of today or later.';
 end if;
 if exists(select 1 from public.academyos_active_pickup_permissions(access.workspace_id,access.student_id,today) p
  where lower(p.name)=lower(p_name)) then
  raise exception using errcode='23505',message='This name is already on the child’s pickup list.';
 end if;
 insert into public.academyos_pickup_permissions(id,workspace_id,student_id,name,relationship,expires_on,guardian_link_id,created_by)
 values(p_id,access.workspace_id,access.student_id,p_name,p_relationship,p_expires,p_link,p_actor)
 on conflict (id) do nothing;
 if not found then
  raise exception using errcode='40001',message='This permission changed. Reopen the form and try again.';
 end if;
end;
$$;

create function public.academyos_pickup_office_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,false);
begin
 if not exists(
  select 1 from jsonb_array_elements(config->'members') m
  join public.academyos_invitations i on i.workspace_id=p_workspace and i.member_id=p_member
   and i.user_id=p_actor and i.email=lower(m->>'email') and i.status='accepted'
  where m->>'id'=p_member and m->>'role'='Front office' and m->>'status'='Active'
 ) then
  raise exception using errcode='42501',message='An active Front Office assignment is required.';
 end if;
 return config;
end;
$$;

create function public.academyos_search_office_pickup(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_query text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 campuses text[]:=array(select public.academyos_approval_campuses(config,p_member));
 term text:=lower(btrim(p_query));
begin
 if term is null or length(term) not between 2 and 100 or term ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Enter at least two characters of the student’s name or admission number.';
 end if;

 return (
  with matches as materialized (
   select s->>'id' as id,s->>'name' as name,s->>'admissionNo' as "admissionNo",
    c.value->>'name' as campus,(lower(s->>'admissionNo')=term) as exact
   from jsonb_array_elements(config->'students') s
   cross join lateral (select public.academyos_certificate_campus(config,s->>'id') as value) c
   where (strpos(lower(s->>'name'),term)>0 or strpos(lower(s->>'admissionNo'),term)>0)
    and (c.value->>'id')=any(campuses)
   order by exact desc nulls last,lower(s->>'name'),s->>'id' limit 21
  )
  select jsonb_build_object(
   'campusMissing',cardinality(campuses)=0,'hasMore',(select count(*)>20 from matches),
   'students',coalesce((select jsonb_agg(to_jsonb(m)-'exact' order by exact desc nulls last,lower(name),id)
    from (select * from matches order by exact desc nulls last,lower(name),id limit 20) m),'[]')
  )
 );
end;
$$;

create function public.academyos_check_office_pickup(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 campus jsonb:=public.academyos_certificate_campus(config,p_student);
 student jsonb;
begin
 select s into student from jsonb_array_elements(config->'students') s where s->>'id'=p_student;
 if student is null or campus is null or not exists(
  select 1 from public.academyos_approval_campuses(config,p_member) c where c=campus->>'id'
 ) then
  raise exception using errcode='42501',message='This student is outside your assigned campuses.';
 end if;
 return jsonb_build_object('student',jsonb_build_object(
  'id',p_student,'name',student->>'name','admissionNo',student->>'admissionNo','campus',campus->>'name'),
  'checkedAt',clock_timestamp(),
  'people',public.academyos_pickup_people(p_workspace,p_student,public.academyos_ptm_local_now(config)::date));
end;
$$;

revoke all on function public.academyos_active_pickup_permissions(uuid,text,date),
 public.academyos_pickup_people(uuid,text,date),
 public.academyos_read_family_pickup(uuid,uuid,text,integer),
 public.academyos_change_pickup_permission(uuid,uuid,text,integer,uuid,text,text,text,date),
 public.academyos_pickup_office_scope(uuid,integer,uuid,text),
 public.academyos_search_office_pickup(uuid,integer,uuid,text,text),
 public.academyos_check_office_pickup(uuid,integer,uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_family_pickup(uuid,uuid,text,integer),
 public.academyos_change_pickup_permission(uuid,uuid,text,integer,uuid,text,text,text,date),
 public.academyos_search_office_pickup(uuid,integer,uuid,text,text),
 public.academyos_check_office_pickup(uuid,integer,uuid,text,text)
 to service_role;

notify pgrst,'reload schema';
commit;
