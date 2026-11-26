begin;

create table public.academyos_arts_ensembles (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 name text not null check (length(btrim(name)) between 1 and 80),
 kind text not null check (kind in ('Choir','Band','Dance','Drama','Other')),
 active boolean not null default true,
 revision integer not null default 1 check (revision>0),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (workspace_id,id)
);
create unique index academyos_arts_ensemble_name on public.academyos_arts_ensembles(workspace_id,campus_id,lower(name));

create table public.academyos_arts_ensemble_members (
 id uuid primary key,
 workspace_id uuid not null,
 ensemble_id uuid not null,
 student_id text not null check (length(student_id) between 1 and 64),
 added_by uuid references auth.users(id) on delete set null,
 added_at timestamptz not null default now(),
 removed_by uuid references auth.users(id) on delete set null,
 removed_at timestamptz,
 foreign key (workspace_id,ensemble_id) references public.academyos_arts_ensembles(workspace_id,id) on delete cascade
);
create unique index academyos_arts_ensemble_one_active_member
 on public.academyos_arts_ensemble_members(workspace_id,ensemble_id,student_id) where removed_at is null;

alter table public.academyos_arts_ensembles enable row level security;
alter table public.academyos_arts_ensemble_members enable row level security;
revoke all on public.academyos_arts_ensembles,public.academyos_arts_ensemble_members from public,anon,authenticated;
grant select,insert,update(name,kind,active,revision,updated_by,updated_at) on public.academyos_arts_ensembles to service_role;
grant select,insert,update(removed_by,removed_at) on public.academyos_arts_ensemble_members to service_role;

alter table public.academyos_rehearsals add column ensemble_id uuid,
 add foreign key (workspace_id,ensemble_id) references public.academyos_arts_ensembles(workspace_id,id);
grant update(ensemble_id) on public.academyos_rehearsals to service_role;
create index academyos_rehearsals_ensemble_slots on public.academyos_rehearsals(workspace_id,ensemble_id,rehearsal_date) where cancelled_at is null;

create function public.academyos_read_arts_ensembles(
 p_workspace uuid,p_revision integer,p_member text,p_view text,p_ensemble uuid,p_campus text,p_query text,p_page integer,p_active_only boolean
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 school jsonb;
 ensemble public.academyos_arts_ensembles;
 campuses jsonb;
 campus_ids text[];
 records jsonb;
 has_more boolean:=false;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload ensembles.'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='22023',message='Choose a campus assigned to you.';
 end if;

 if p_view='ensembles' then
  with visible as (
   select e.* from public.academyos_arts_ensembles e
   where e.workspace_id=p_workspace and e.campus_id=any(campus_ids) and (p_campus is null or e.campus_id=p_campus)
    and (not p_active_only or e.active) and (p_query='' or strpos(lower(e.name),lower(p_query))>0)
   order by e.active desc,lower(e.name),e.id limit 21 offset p_page::bigint*20
  ), page as (
   select *,row_number() over(order by active desc,lower(name),id) as position from visible
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'campusId',e.campus_id,'name',e.name,'kind',e.kind,'active',e.active,'revision',e.revision,
   'size',(select count(*) from public.academyos_arts_ensemble_members m where m.workspace_id=p_workspace
    and m.ensemble_id=e.id and m.removed_at is null)) order by e.position) filter(where e.position<=20),'[]'),count(*)>20
   into records,has_more from page e;
 elsif p_view in ('roster','students') then
  select e.* into ensemble from public.academyos_arts_ensembles e
   where e.id=p_ensemble and e.workspace_id=p_workspace and e.campus_id=any(campus_ids);
  if not found then raise exception using errcode='22023',message='Choose an ensemble at a campus assigned to you.'; end if;

  if p_view='students' then
   if not ensemble.active then raise exception using errcode='40001',message='Restore this ensemble before adding students.'; end if;
   select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by lower(b.name),b.id),'[]') into records
   from public.academyos_department_asset_borrowers(school,ensemble.campus_id,'student',p_query,null) b
   where not exists(select 1 from public.academyos_arts_ensemble_members m where m.workspace_id=p_workspace
    and m.ensemble_id=ensemble.id and m.student_id=b.id and m.removed_at is null);
  else
   with students as materialized (
    select s->>'id' as id,s->>'name' as name from jsonb_array_elements(school->'students') s
   ), current_members as (
    select m.id,case when public.academyos_certificate_campus(school,s.id)->>'id'=ensemble.campus_id then s.name end as name
    from public.academyos_arts_ensemble_members m left join students s on s.id=m.student_id
    where m.workspace_id=p_workspace and m.ensemble_id=ensemble.id and m.removed_at is null
   ), visible as (
    select * from current_members order by lower(name) nulls last,id limit 21 offset p_page::bigint*20
   ), page as (
    select *,row_number() over(order by lower(name) nulls last,id) as position from visible
   )
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by position) filter(where position<=20),'[]'),
    count(*)>20 into records,has_more from page;
  end if;
 else
  raise exception using errcode='22023',message='Choose a valid ensemble view.';
 end if;

 return jsonb_build_object('campuses',campuses,'records',records,'hasMore',has_more);
end;
$$;

create function public.academyos_write_arts_ensemble(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 ensemble public.academyos_arts_ensembles;
 campus_ids text[];
 campus_value text:=p_values->>'campusId';
 ensemble_id_value uuid:=(p_values->>'ensembleId')::uuid;
 student_value text:=p_values->>'studentId';
 name_value text:=p_values->>'name';
 kind_value text:=p_values->>'kind';
 active_value boolean:=(p_values->>'active')::boolean;
 expected_revision integer:=(p_values->>'revision')::integer;
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload ensembles.'; end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]) into campus_ids
 from jsonb_array_elements(school->'campuses') c where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 if p_action='create' then
  if not coalesce(campus_value=any(campus_ids),false) then
   raise exception using errcode='22023',message='Choose a campus assigned to you.';
  end if;
  insert into public.academyos_arts_ensembles(id,workspace_id,campus_id,name,kind,created_by,updated_by)
   values(p_id,p_workspace,campus_value,name_value,kind_value,p_actor,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_arts_ensembles e where e.id=p_id and e.workspace_id=p_workspace
    and e.campus_id=campus_value and e.name=name_value and e.kind=kind_value and e.created_by=p_actor and e.revision=1) then return; end if;
  raise exception using errcode='40001',message='This request conflicts with a saved ensemble.';
 end if;

 if p_action='edit' then ensemble_id_value:=p_id; end if;
 select e.* into ensemble from public.academyos_arts_ensembles e
  where e.id=ensemble_id_value and e.workspace_id=p_workspace and e.campus_id=any(campus_ids) for update;
 if not found then raise exception using errcode='22023',message='Choose an ensemble at a campus assigned to you.'; end if;
 if p_action='edit' then
  if ensemble.name=name_value and ensemble.kind=kind_value and ensemble.active=active_value and
   (ensemble.revision=expected_revision or (ensemble.revision=expected_revision+1 and ensemble.updated_by=p_actor)) then return; end if;
  if ensemble.revision is distinct from expected_revision then
   raise exception using errcode='40001',message='This ensemble changed. Reopen it before editing.';
  end if;
  update public.academyos_arts_ensembles set name=name_value,kind=kind_value,active=active_value,revision=revision+1,
   updated_by=p_actor,updated_at=now() where id=ensemble.id;
 elsif p_action='add_member' then
  if exists(select 1 from public.academyos_arts_ensemble_members m where m.id=p_id and m.workspace_id=p_workspace
   and m.ensemble_id=ensemble.id and m.student_id=student_value and m.added_by=p_actor) then return; end if;
  if not ensemble.active then raise exception using errcode='40001',message='Restore this ensemble before adding students.'; end if;
  if not exists(select 1 from public.academyos_department_asset_borrowers(school,ensemble.campus_id,'student','',student_value)) then
   raise exception using errcode='22023',message='Choose a student assigned to this ensemble’s campus.';
  end if;
  if exists(select 1 from public.academyos_arts_ensemble_members m where m.workspace_id=p_workspace
   and m.ensemble_id=ensemble.id and m.student_id=student_value and m.removed_at is null) then
   raise exception using errcode='40001',message='This student is already in the ensemble.';
  end if;
  insert into public.academyos_arts_ensemble_members(id,workspace_id,ensemble_id,student_id,added_by)
   values(p_id,p_workspace,ensemble.id,student_value,p_actor) on conflict(id) do nothing;
  if not found then raise exception using errcode='40001',message='This request conflicts with a saved roster member.'; end if;
 elsif p_action='remove_member' then
  update public.academyos_arts_ensemble_members set removed_by=p_actor,removed_at=now()
   where id=p_id and workspace_id=p_workspace and ensemble_id=ensemble.id and removed_at is null;
  if not found and not exists(select 1 from public.academyos_arts_ensemble_members where id=p_id and workspace_id=p_workspace
   and ensemble_id=ensemble.id) then raise exception using errcode='22023',message='Choose a member of this ensemble.'; end if;
 else
  raise exception using errcode='22023',message='Choose a valid ensemble action.';
 end if;
end;
$$;

create function public.academyos_read_rehearsals_with_ensembles(
 p_workspace uuid,p_revision integer,p_member text,p_from date,p_through date,p_campus text,p_page integer
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with schedule as materialized (
  select public.academyos_read_rehearsals(p_workspace,p_revision,p_member,p_from,p_through,p_campus,p_page) as body
 )
 select s.body || jsonb_build_object('records',(
  select coalesce(jsonb_agg(entry.value || jsonb_build_object('ensembleId',r.ensemble_id) order by entry.ordinality),'[]')
  from jsonb_array_elements(s.body->'records') with ordinality entry
  join public.academyos_rehearsals r on r.workspace_id=p_workspace and r.id=(entry.value->>'id')::uuid
 )) from schedule s;
$$;

create function public.academyos_write_rehearsal_with_ensemble(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 campus_ids text[];
 room_campus text;
 previous public.academyos_rehearsals;
 ensemble public.academyos_arts_ensembles;
 selection uuid:=(p_values->>'ensembleId')::uuid;
 chosen_room uuid:=(p_values->>'roomId')::uuid;
begin
 if p_action not in ('schedule','reschedule') then
  perform public.academyos_write_rehearsal(p_workspace,p_revision,p_actor,p_member,p_action,p_id,p_today,p_values);
  return;
 end if;

 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload the rehearsal schedule.'; end if;
 select coalesce(array_agg(c->>'id'),array[]::text[]) into campus_ids
 from jsonb_array_elements(school->'campuses') c where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;

 perform pg_advisory_xact_lock(hashtextextended('academyos:rehearsal:'||p_workspace::text,0));
 select r.* into previous from public.academyos_rehearsals r
  join public.academyos_rehearsal_rooms room on room.workspace_id=r.workspace_id and room.id=r.room_id
  where r.workspace_id=p_workspace and r.id=p_id and room.campus_id=any(campus_ids);
 if p_action='reschedule' and not (p_values ? 'ensembleId') then selection:=previous.ensemble_id; end if;

 if previous.id is not null and previous.ensemble_id is distinct from selection and (
   p_action='schedule' or previous.revision is distinct from (p_values->>'revision')::integer
 ) then raise exception using errcode='40001',message='This rehearsal changed. Reopen it before updating the ensemble.'; end if;

 if selection is not null then
  select r.campus_id into room_campus from public.academyos_rehearsal_rooms r
   where r.workspace_id=p_workspace and r.id=chosen_room and r.campus_id=any(campus_ids);
  select e.* into ensemble from public.academyos_arts_ensembles e
   where e.workspace_id=p_workspace and e.id=selection and e.campus_id=room_campus for share;
  if ensemble.id is null or (not ensemble.active and previous.ensemble_id is distinct from selection) then
   raise exception using errcode='22023',message='Choose an active ensemble at the rehearsal room’s campus.';
  end if;
  if exists(select 1 from public.academyos_rehearsals r where r.workspace_id=p_workspace and r.ensemble_id=selection
   and r.id<>p_id and r.cancelled_at is null and r.rehearsal_date=(p_values->>'date')::date
   and r.starts_at<(p_values->>'endsAt')::time and r.ends_at>(p_values->>'startsAt')::time) then
    raise exception using errcode='40001',message='This ensemble already has a rehearsal during that time.';
  end if;
  p_values:=p_values || jsonb_build_object('group',case when previous.ensemble_id=selection then previous.group_name else ensemble.name end);
 end if;

 perform public.academyos_write_rehearsal(p_workspace,p_revision,p_actor,p_member,p_action,p_id,p_today,p_values);
 if selection is distinct from previous.ensemble_id then
  update public.academyos_rehearsals set ensemble_id=selection,
   revision=case when revision=previous.revision then revision+1 else revision end,
   updated_by=p_actor,updated_at=now()
   where id=p_id and workspace_id=p_workspace;
 end if;
end;
$$;

revoke all on function public.academyos_read_arts_ensembles(uuid,integer,text,text,uuid,text,text,integer,boolean),
 public.academyos_write_arts_ensemble(uuid,integer,uuid,text,text,uuid,jsonb),
 public.academyos_read_rehearsals_with_ensembles(uuid,integer,text,date,date,text,integer),
 public.academyos_write_rehearsal_with_ensemble(uuid,integer,uuid,text,text,uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_read_arts_ensembles(uuid,integer,text,text,uuid,text,text,integer,boolean),
 public.academyos_write_arts_ensemble(uuid,integer,uuid,text,text,uuid,jsonb),
 public.academyos_read_rehearsals_with_ensembles(uuid,integer,text,date,date,text,integer),
 public.academyos_write_rehearsal_with_ensemble(uuid,integer,uuid,text,text,uuid,date,jsonb) to service_role;

commit;
