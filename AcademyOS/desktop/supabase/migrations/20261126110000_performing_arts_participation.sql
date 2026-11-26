begin;

create table public.academyos_arts_participation_shares (
 workspace_id uuid not null,
 performance_id uuid not null,
 participants jsonb not null check (jsonb_typeof(participants)='array'),
 active boolean not null,
 revision integer not null default 1 check (revision>0),
 published_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 check (active or jsonb_array_length(participants)=0),
 primary key (workspace_id,performance_id),
 foreign key (workspace_id,performance_id) references public.academyos_arts_performances(workspace_id,id) on delete cascade
);
create index academyos_arts_active_participation on public.academyos_arts_participation_shares(workspace_id,performance_id) where active;
alter table public.academyos_arts_participation_shares enable row level security;
revoke all on public.academyos_arts_participation_shares from public,anon,authenticated;
grant select,insert,update(participants,active,revision,published_at,updated_at,updated_by) on public.academyos_arts_participation_shares to service_role;

create function public.academyos_arts_participants(p_workspace uuid,p_school jsonb,p_performance uuid,p_campus text)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with ensemble_students as (
  select distinct m.student_id from public.academyos_arts_performance_links l
   join public.academyos_arts_ensembles e on e.workspace_id=l.workspace_id and e.id=l.ensemble_id
   join public.academyos_arts_ensemble_members m on m.workspace_id=e.workspace_id and m.ensemble_id=e.id
   where l.workspace_id=p_workspace and l.performance_id=p_performance and l.removed_at is null
    and e.active and e.campus_id=p_campus and m.removed_at is null
 ), eligible as (
  select distinct c->>'id' as class_id,s.student_id
   from jsonb_array_elements(p_school->'classes') c
   cross join lateral jsonb_array_elements_text(c->'studentIds') member
   join ensemble_students s on s.student_id=member
   where c->>'campusId'=p_campus and nullif(c->>'classTeacherId','') is not null
    and exists(select 1 from jsonb_array_elements(p_school->'students') student where student->>'id'=s.student_id)
 )
 select coalesce(jsonb_agg(jsonb_build_object('classId',class_id,'studentId',student_id) order by class_id,student_id),'[]')
 from eligible;
$$;

create function public.academyos_arts_participation_classes(p_school jsonb,p_participants jsonb,p_campus text,p_teacher text)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with classes as (
  select c->>'id' as id,concat_ws(' ',c->>'grade',c->>'section') as name,c->'studentIds' as roster
   from jsonb_array_elements(p_school->'classes') c
   where c->>'campusId'=p_campus and nullif(c->>'classTeacherId','') is not null
    and (p_teacher is null or c->>'classTeacherId'=p_teacher)
 ), students as (
  select s->>'id' as id,s->>'name' as name from jsonb_array_elements(p_school->'students') s
 ), class_lists as (
  select c.id,c.name,jsonb_agg(s.name order by lower(s.name),s.id) as students
   from jsonb_array_elements(p_participants) p
   join classes c on c.id=p->>'classId' and c.roster ? (p->>'studentId')
   join students s on s.id=p->>'studentId'
   group by c.id,c.name
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'students',students) order by name,id),'[]')
 from class_lists;
$$;

create function public.academyos_read_arts_participation(
 p_workspace uuid,p_revision integer,p_member text,p_performance uuid
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 performance public.academyos_arts_performances;
 share public.academyos_arts_participation_shares;
 preview jsonb;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Refresh the performance plan.'; end if;
 select p.* into performance from public.academyos_arts_performances p
  where p.workspace_id=p_workspace and p.id=p_performance and exists(
   select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=p.campus_id
    and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
  );
 if not found then raise exception using errcode='22023',message='Choose a performance at a campus assigned to you.'; end if;
 select * into share from public.academyos_arts_participation_shares
  where workspace_id=p_workspace and performance_id=p_performance;
 preview:=public.academyos_arts_participants(p_workspace,school,p_performance,performance.campus_id);
 return jsonb_build_object('classes',public.academyos_arts_participation_classes(school,preview,performance.campus_id,null),
  'count',jsonb_array_length(preview),'active',coalesce(share.active,false),'revision',coalesce(share.revision,0),
  'changed',coalesce(share.active,false) and share.participants is distinct from preview,
  'token',md5(preview::text));
end;
$$;

create function public.academyos_write_arts_participation(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_performance uuid,
 p_share_revision integer,p_action text,p_token text
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 performance public.academyos_arts_performances;
 share public.academyos_arts_participation_shares;
 preview jsonb;
 matching_revision boolean;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Refresh the performance plan.'; end if;
 select p.* into performance from public.academyos_arts_performances p
  where p.workspace_id=p_workspace and p.id=p_performance and exists(
   select 1 from jsonb_array_elements(school->'campuses') c where c->>'id'=p.campus_id
    and (c->>'inChargeId'=p_member or (c->'staffIds') ? p_member)
  ) for update;
 if not found then raise exception using errcode='22023',message='Choose a performance at a campus assigned to you.'; end if;
 select * into share from public.academyos_arts_participation_shares
  where workspace_id=p_workspace and performance_id=p_performance;
 matching_revision:=coalesce(share.revision,0)=p_share_revision;

 if p_action='withdraw' then
  if not coalesce(share.active,false) and (matching_revision or
   (share.revision=p_share_revision+1 and share.updated_by=p_actor)) then return; end if;
  if not matching_revision then raise exception using errcode='40001',message='The shared list changed. Refresh it before withdrawing.'; end if;
  update public.academyos_arts_participation_shares set active=false,participants='[]',revision=revision+1,
   updated_at=now(),updated_by=p_actor where workspace_id=p_workspace and performance_id=p_performance;
  return;
 end if;
 if p_action<>'publish' then raise exception using errcode='22023',message='Choose a participation sharing action.'; end if;

 -- Compare and publish one roster while the linked ensembles cannot change.
 perform e.id from public.academyos_arts_performance_links l
  join public.academyos_arts_ensembles e on e.workspace_id=l.workspace_id and e.id=l.ensemble_id
  where l.workspace_id=p_workspace and l.performance_id=p_performance and l.removed_at is null
  order by e.id for share of e;
 preview:=public.academyos_arts_participants(p_workspace,school,p_performance,performance.campus_id);
 if md5(preview::text) is distinct from p_token then
  raise exception using errcode='40001',message='Participants changed. Refresh and review the list before sharing.';
 end if;
 if share.active and share.participants=preview and (matching_revision or
  (share.revision=p_share_revision+1 and share.updated_by=p_actor)) then return; end if;
 if not matching_revision then raise exception using errcode='40001',message='The shared list changed. Refresh it before sharing.'; end if;
 if performance.status='cancelled' then
  raise exception using errcode='22023',message='Reopen this performance before sharing participation.';
 end if;
 if jsonb_array_length(preview)=0 then
  raise exception using errcode='22023',message='Add a linked ensemble with students assigned to a class teacher.';
 end if;
 insert into public.academyos_arts_participation_shares(workspace_id,performance_id,participants,active,updated_by)
  values(p_workspace,p_performance,preview,true,p_actor)
 on conflict(workspace_id,performance_id) do update set participants=excluded.participants,active=true,
  revision=academyos_arts_participation_shares.revision+1,published_at=now(),updated_at=now(),updated_by=p_actor;
end;
$$;

create function public.academyos_read_teacher_arts_participation(
 p_workspace uuid,p_revision integer,p_teacher text,p_today date,p_page integer
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 result jsonb;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload My classes.'; end if;
 if nullif(p_teacher,'') is null then
  raise exception using errcode='22023',message='Choose a class teacher assignment.';
 end if;
 with assigned_classes as (
  select c->>'id' as id,c->>'campusId' as campus_id from jsonb_array_elements(school->'classes') c
   where c->>'classTeacherId'=p_teacher
 ), candidates as (
  select p.*,s.participants,
   case when p.performance_date>=p_today then 0 else 1 end as sort_group,
   abs(p.performance_date-p_today) as sort_date
  from public.academyos_arts_participation_shares s
  join public.academyos_arts_performances p on p.workspace_id=s.workspace_id and p.id=s.performance_id
  where s.workspace_id=p_workspace and s.active and exists(
   select 1 from assigned_classes c where c.campus_id=p.campus_id
    and s.participants @> jsonb_build_array(jsonb_build_object('classId',c.id))
  )
 ), scoped as materialized (
  select p.*,public.academyos_arts_participation_classes(school,p.participants,p.campus_id,p_teacher) as classes from candidates p
 ), visible as (
  select * from scoped where jsonb_array_length(classes)>0
  order by sort_group,sort_date,starts_at,id limit 21 offset p_page::bigint*20
 ), page as (
  select *,row_number() over(order by sort_group,sort_date,starts_at,id) as position from visible
 )
 select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'venue',p.venue,
   'date',p.performance_date,'startsAt',to_char(p.starts_at,'HH24:MI'),'endsAt',to_char(p.ends_at,'HH24:MI'),
   'status',p.status,'classes',p.classes) order by p.position) filter(where p.position<=20),'[]'),
   'hasMore',count(*)>20) into result from page p;
 return result;
end;
$$;

revoke all on function public.academyos_arts_participants(uuid,jsonb,uuid,text),
 public.academyos_arts_participation_classes(jsonb,jsonb,text,text),
 public.academyos_read_arts_participation(uuid,integer,text,uuid),
 public.academyos_write_arts_participation(uuid,integer,uuid,text,uuid,integer,text,text),
 public.academyos_read_teacher_arts_participation(uuid,integer,text,date,integer) from public,anon,authenticated;
grant execute on function public.academyos_arts_participants(uuid,jsonb,uuid,text),
 public.academyos_arts_participation_classes(jsonb,jsonb,text,text),
 public.academyos_read_arts_participation(uuid,integer,text,uuid),
 public.academyos_write_arts_participation(uuid,integer,uuid,text,uuid,integer,text,text),
 public.academyos_read_teacher_arts_participation(uuid,integer,text,date,integer) to service_role;

commit;
