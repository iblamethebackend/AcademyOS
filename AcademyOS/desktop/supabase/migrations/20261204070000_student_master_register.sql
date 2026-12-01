begin;

create table public.academyos_student_sr_numbers (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 sr_number text not null check (length(sr_number) between 1 and 64 and sr_number=btrim(sr_number) and sr_number !~ '[[:cntrl:]]'),
 primary key(workspace_id,student_id)
);
create unique index academyos_student_sr_number_unique on public.academyos_student_sr_numbers(workspace_id,lower(sr_number));

create table public.academyos_student_siblings (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 first_student text not null check (length(first_student) between 1 and 64),
 second_student text not null check (length(second_student) between 1 and 64),
 primary key(workspace_id,first_student,second_student),
 check (first_student collate "C" < second_student collate "C")
);
create index academyos_student_siblings_reverse on public.academyos_student_siblings(workspace_id,second_student);

create table public.academyos_student_register_events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 member_id text not null,
 action text not null check (action in ('search','view','set_sr','link_sibling','unlink_sibling')),
 student_ids text[] not null,
 occurred_at timestamptz not null default clock_timestamp()
);
create index academyos_student_register_events_workspace on public.academyos_student_register_events(workspace_id,occurred_at desc);

alter table public.academyos_student_sr_numbers enable row level security;
alter table public.academyos_student_siblings enable row level security;
alter table public.academyos_student_register_events enable row level security;
revoke all on public.academyos_student_sr_numbers,public.academyos_student_siblings,public.academyos_student_register_events
 from public,anon,authenticated,service_role;

create function public.academyos_student_register_scope(p_workspace uuid,p_revision integer,p_actor uuid,p_member text)
returns jsonb language plpgsql set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,false);
begin
 if not exists(
  select 1 from jsonb_array_elements(config->'members') m
  join public.academyos_invitations i on i.workspace_id=p_workspace and i.member_id=m->>'id'
   and i.user_id=p_actor and i.email=lower(m->>'email') and i.status='accepted'
  where m->>'id'=p_member and m->>'status'='Active' and m->>'role' in ('Admissions','Front office')
 ) then
  raise exception using errcode='42501',message='An active Admissions or Front Office assignment is required.';
 end if;
 return config;
end;
$$;

-- Prefer the current class campus. Use the direct campus roster for older imports without a class assignment.
-- Resolve ambiguity before applying staff scope so access to one campus cannot hide a conflicting assignment.
create function public.academyos_student_register_roster(p_config jsonb,p_campuses text[],p_students text[] default null)
returns table(student_id text,student_name text,admission_no text,grade text,class_name text,campus_id text,campus_name text)
language sql stable set search_path=''
as $$
 with campuses as materialized (
  select c->>'id' id,c->>'name' name,c->'studentIds' roster from jsonb_array_elements(p_config->'campuses') c
 ), classes as materialized (
  select item.id,campuses.id campus_id,
   nullif(concat_ws(' ',nullif(btrim(c->>'grade'),''),nullif(btrim(c->>'section'),''),nullif(btrim(c->>'stream'),'')),'') class_name
  from jsonb_array_elements(p_config->'classes') c
  join campuses on campuses.id=c->>'campusId'
  cross join lateral jsonb_array_elements_text(c->'studentIds') item(id)
  where p_students is null or item.id=any(p_students)
 ), locations as (
  select id,campus_id,class_name from classes
  union all
  select item.id,campuses.id,null::text
  from campuses cross join lateral jsonb_array_elements_text(campuses.roster) item(id)
  where (p_students is null or item.id=any(p_students)) and not exists(select 1 from classes where classes.id=item.id)
 ), resolved as (
  select id,max(campus_id) campus_id,max(class_name) class_name
  from locations group by id having count(distinct campus_id)=1
 )
 select s->>'id',s->>'name',s->>'admissionNo',s->>'grade',r.class_name,c.id,c.name
 from jsonb_array_elements(p_config->'students') s
 join resolved r on r.id=s->>'id' join campuses c on c.id=r.campus_id
 where c.id=any(p_campuses) and nullif(btrim(s->>'admissionNo'),'') is not null;
$$;

create function public.academyos_read_student_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text,p_exclude text,p_query text,p_campus text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_student_register_scope(p_workspace,p_revision,p_actor,p_member);
 campuses text[]:=array(select public.academyos_approval_campuses(config,p_member));
 selected_campuses text[]:=campuses;
 term text:=lower(btrim(coalesce(p_query,'')));
 result jsonb;
 exposed text[];
begin
 if p_student is not null then
  select jsonb_build_object('id',r.student_id,'name',r.student_name,'admissionNo',r.admission_no,
   'grade',r.grade,'className',r.class_name,'campusId',r.campus_id,'campus',r.campus_name,'srNumber',n.sr_number)
  into result
  from public.academyos_student_register_roster(config,campuses,array[p_student]) r
  left join public.academyos_student_sr_numbers n on n.workspace_id=p_workspace and n.student_id=r.student_id;
  if result is null then return null; end if;

  result:=result || jsonb_build_object('guardians',(
   select coalesce(jsonb_agg(jsonb_build_object(
     'email',g.email,'status',case when g.user_id is not null and g.accepted_at is not null then 'linked'
      when g.accepted_at is not null then 'account_removed' else 'invited' end
    ) order by g.email),'[]')
   from public.academyos_family_links g
   where g.workspace_id=p_workspace and g.student_id=p_student and g.role='guardian' and g.revoked_at is null
  ),'siblings',(
   select coalesce(jsonb_agg(jsonb_build_object('id',r.student_id,'name',r.student_name,'admissionNo',r.admission_no,
    'className',r.class_name,'grade',r.grade,'campus',r.campus_name) order by lower(r.student_name),r.student_id),'[]')
   from public.academyos_student_register_roster(config,campuses,array(
    select case when s.first_student=p_student then s.second_student else s.first_student end
    from public.academyos_student_siblings s
    where s.workspace_id=p_workspace and p_student in (s.first_student,s.second_student)
   )) r
  ));
  insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids)
  values(p_workspace,p_actor,p_member,'view',array[p_student] || array(select s->>'id' from jsonb_array_elements(result->'siblings') s));
  return result;
 end if;

 if p_page is null or p_page not between 0 and 1000 or length(term)>100 or term ~ '[[:cntrl:]]' then
  raise exception using errcode='22023',message='Check your search or page number.';
 end if;
 if p_campus is not null then
  if not (p_campus=any(campuses)) then
   raise exception using errcode='42501',message='Choose one of your assigned campuses.';
  end if;
  selected_campuses:=array[p_campus];
 end if;
 if p_exclude is not null and not exists(select 1 from public.academyos_student_register_roster(config,campuses,array[p_exclude])) then
  return null;
 end if;

 with matching as materialized (
  select r.*,n.sr_number,(term<>'' and (lower(r.admission_no)=term or lower(n.sr_number)=term)) is true exact
  from public.academyos_student_register_roster(config,selected_campuses) r
  left join public.academyos_student_sr_numbers n on n.workspace_id=p_workspace and n.student_id=r.student_id
  where (term='' or strpos(lower(r.student_name),term)>0 or strpos(lower(r.admission_no),term)>0
   or strpos(lower(n.sr_number),term)>0)
   and (p_exclude is null or (r.student_id<>p_exclude and not exists(
    select 1 from public.academyos_student_siblings s where s.workspace_id=p_workspace
     and s.first_student=least(p_exclude collate "C",r.student_id collate "C")
     and s.second_student=greatest(p_exclude collate "C",r.student_id collate "C")
   )))
  order by exact desc,lower(r.student_name),r.student_id offset p_page*20 limit 21
 ), page_rows as (
  select * from matching order by exact desc,lower(student_name),student_id limit 20
 )
 select jsonb_build_object(
  'students',coalesce(jsonb_agg(jsonb_build_object('id',student_id,'name',student_name,'admissionNo',admission_no,
   'grade',grade,'className',class_name,'campusId',campus_id,'campus',campus_name,'srNumber',sr_number)
    order by exact desc,lower(student_name),student_id),'[]'),
  'hasMore',p_page<1000 and (select count(*)>20 from matching),
  'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
   from jsonb_array_elements(config->'campuses') c where (c->>'id')=any(campuses)),'[]')
 ),array_agg(student_id)
 into result,exposed from page_rows;

 if exposed is not null then
  insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids)
  values(p_workspace,p_actor,p_member,'search',exposed);
 end if;
 return result;
end;
$$;

create function public.academyos_write_student_register(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text,p_action text,p_sr text,p_previous_sr text,p_sibling text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_student_register_scope(p_workspace,p_revision,p_actor,p_member);
 campuses text[]:=array(select public.academyos_approval_campuses(config,p_member));
 first_id text:=least(p_student collate "C",p_sibling collate "C");
 second_id text:=greatest(p_student collate "C",p_sibling collate "C");
 changed boolean;
begin
 if not exists(select 1 from public.academyos_student_register_roster(config,campuses,array[p_student])) then
  raise exception using errcode='42501',message='This student is unavailable at your assigned campuses.';
 end if;

 if p_action='set_sr' then
  if p_sr is null or length(p_sr) not between 1 and 64 or p_sr<>btrim(p_sr) or p_sr ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Enter a Scholar Register number of up to 64 characters.';
  end if;
  if p_previous_sr is not null and not exists(select 1 from public.academyos_student_sr_numbers
    where workspace_id=p_workspace and student_id=p_student) then
   raise exception using errcode='40001',message='The SR number changed. Reopen the student record and try again.';
  end if;

  insert into public.academyos_student_sr_numbers as existing(workspace_id,student_id,sr_number)
  values(p_workspace,p_student,p_sr)
  on conflict(workspace_id,student_id) do update set sr_number=excluded.sr_number
   where existing.sr_number=p_previous_sr or existing.sr_number=excluded.sr_number;
  if not found then
   raise exception using errcode='40001',message='The SR number changed. Reopen the student record and try again.';
  end if;
  changed:=true;
 elsif p_action in ('link_sibling','unlink_sibling') then
  if p_sibling is null or p_sibling=p_student then
   raise exception using errcode='22023',message='Choose a different enrolled student.';
  end if;
  if not exists(select 1 from public.academyos_student_register_roster(config,campuses,array[p_sibling])) then
   raise exception using errcode='42501',message='Both students must be at your assigned campuses.';
  end if;
  if p_action='link_sibling' then
   insert into public.academyos_student_siblings(workspace_id,first_student,second_student)
   values(p_workspace,first_id,second_id) on conflict do nothing;
  else
   delete from public.academyos_student_siblings s
   where s.workspace_id=p_workspace and s.first_student=first_id and s.second_student=second_id;
  end if;
  changed:=found;
 else
  raise exception using errcode='22023',message='Choose a valid student register action.';
 end if;

 if changed then
  insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids)
  values(p_workspace,p_actor,p_member,p_action,
   case when p_action='set_sr' then array[p_student] else array[p_student,p_sibling] end);
 end if;
end;
$$;

revoke all on function public.academyos_student_register_scope(uuid,integer,uuid,text),
 public.academyos_student_register_roster(jsonb,text[],text[]),
 public.academyos_read_student_register(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_write_student_register(uuid,integer,uuid,text,text,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_student_register(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_write_student_register(uuid,integer,uuid,text,text,text,text,text,text) to service_role;

notify pgrst,'reload schema';
commit;
