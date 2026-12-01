begin;

create table public.academyos_admission_sibling_confirmations (
 id uuid primary key default gen_random_uuid(),
 admission_id uuid not null references public.academyos_admissions(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 campus_id text not null check (length(campus_id) between 1 and 64),
 confirmed_by uuid references auth.users(id) on delete set null,
 confirmed_at timestamptz not null default clock_timestamp(),
 cleared_by uuid references auth.users(id) on delete set null,
 cleared_at timestamptz,
 check (student_id<>admission_id::text),
 check (cleared_by is null or cleared_at is not null)
);
create unique index academyos_admission_sibling_active on public.academyos_admission_sibling_confirmations(admission_id)
 where cleared_at is null;
alter table public.academyos_admission_sibling_confirmations enable row level security;
revoke all on public.academyos_admission_sibling_confirmations from public,anon,authenticated,service_role;

-- Batch results for applications already authorized by the pipeline or the offer approval inbox.
-- Only the flag is returned. The enrolled student's identity has its own campus check.
create function public.academyos_admission_sibling_flags(p_workspace uuid,p_admissions uuid[])
returns table(admission_id uuid,status text) language sql stable security definer set search_path=''
as $$
 with confirmations as materialized (
  select c.admission_id,c.student_id
  from public.academyos_admission_sibling_confirmations c
  join public.academyos_admissions a on a.id=c.admission_id and a.workspace_id=p_workspace
  where c.admission_id=any(p_admissions) and c.cleared_at is null
 ), enrolled as (
  select r.student_id from public.academyos_workspaces w
  cross join lateral public.academyos_student_register_roster(w.configuration,
   array(select c->>'id' from jsonb_array_elements(w.configuration->'campuses') c),
   array(select distinct f.student_id from confirmations f)) r
  where w.id=p_workspace
 )
 select f.admission_id,case when r.student_id is null then 'needs_recheck' else 'confirmed' end
 from confirmations f left join enrolled r on r.student_id=f.student_id;
$$;

create function public.academyos_read_admission_sibling(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_member text,p_admission uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_student_register_scope(p_workspace,p_setup_revision,p_actor,p_member);
 campuses text[]:=array(select public.academyos_approval_campuses(config,p_member));
 application public.academyos_admissions;
 confirmation public.academyos_admission_sibling_confirmations;
 sibling jsonb;
 status_value text;
begin
 select a.* into application from public.academyos_admissions a where a.id=p_admission and a.workspace_id=p_workspace;
 if not found then return null; end if;

 select c.* into confirmation from public.academyos_admission_sibling_confirmations c
 where c.admission_id=p_admission and c.cleared_at is null;
 if confirmation.id is not null then
  select f.status into status_value from public.academyos_admission_sibling_flags(p_workspace,array[p_admission]) f;
  select jsonb_build_object('name',r.student_name,'admissionNo',r.admission_no,'grade',r.grade,
   'className',r.class_name,'campus',r.campus_name) into sibling
  from public.academyos_student_register_roster(config,campuses,array[confirmation.student_id]) r;
  if sibling is not null then
   insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids)
   values(p_workspace,p_actor,p_member,'view',array[confirmation.student_id]);
  end if;
 end if;
 return jsonb_build_object('revision',application.revision,'status',status_value,'sibling',sibling,
  'campusMissing',cardinality(campuses)=0,
  'canEdit',cardinality(campuses)>0 and application.stage in ('enquiry','applied','interaction')
   and (confirmation.id is null or confirmation.campus_id=any(campuses))
   and not exists(select 1 from public.academyos_admission_offers o where o.admission_id=p_admission
    and o.workspace_id=p_workspace and o.status in ('pending','approved','issued')));
end;
$$;

create function public.academyos_write_admission_sibling(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_member text,p_admission uuid,p_revision integer,
 p_action text,p_student text
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_student_register_scope(p_workspace,p_setup_revision,p_actor,p_member);
 campuses text[]:=array(select public.academyos_approval_campuses(config,p_member));
 application public.academyos_admissions;
 confirmation public.academyos_admission_sibling_confirmations;
 campus text;
begin
 -- Offer preparation and review take the workspace lock before locking this application.
 select a.* into application from public.academyos_admissions a
 where a.id=p_admission and a.workspace_id=p_workspace and a.revision=p_revision for update;
 if not found then
  raise exception using errcode='40001',message='This application changed. Reopen the sibling confirmation.';
 end if;
 if application.stage not in ('enquiry','applied','interaction') or exists(
  select 1 from public.academyos_admission_offers o where o.admission_id=p_admission and o.workspace_id=p_workspace
   and o.status in ('pending','approved','issued')
 ) then
  raise exception using errcode='40001',message='Sibling confirmation is locked while the offer is under review or already approved or issued.';
 end if;

 select c.* into confirmation from public.academyos_admission_sibling_confirmations c
 where c.admission_id=p_admission and c.cleared_at is null;
 if cardinality(campuses)=0 or (confirmation.id is not null and not (confirmation.campus_id=any(campuses))) then
  raise exception using errcode='42501',message='Ask staff at the campus that confirmed the sibling to update this application.';
 end if;

 if p_action='confirm' then
  if p_student is null or p_student=p_admission::text then
   raise exception using errcode='22023',message='Choose a different enrolled student.';
  end if;
  select r.campus_id into campus from public.academyos_student_register_roster(config,campuses,array[p_student]) r;
  if not found then
   raise exception using errcode='42501',message='Choose an enrolled sibling at one of your assigned campuses.';
  end if;
  if confirmation.student_id=p_student and confirmation.campus_id=campus then return; end if;
 elsif p_action='clear' then
  if confirmation.id is null then return; end if;
 else
  raise exception using errcode='22023',message='Choose a valid sibling confirmation action.';
 end if;

 update public.academyos_admission_sibling_confirmations
 set cleared_at=clock_timestamp(),cleared_by=p_actor where id=confirmation.id;
 if p_action='confirm' then
  insert into public.academyos_admission_sibling_confirmations(admission_id,student_id,campus_id,confirmed_by)
  values(p_admission,p_student,campus,p_actor);
 end if;
 update public.academyos_admissions set revision=revision+1 where id=p_admission;
end;
$$;

revoke all on function public.academyos_admission_sibling_flags(uuid,uuid[]),
 public.academyos_read_admission_sibling(uuid,integer,uuid,text,uuid),
 public.academyos_write_admission_sibling(uuid,integer,uuid,text,uuid,integer,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_admission_sibling_flags(uuid,uuid[]),
 public.academyos_read_admission_sibling(uuid,integer,uuid,text,uuid),
 public.academyos_write_admission_sibling(uuid,integer,uuid,text,uuid,integer,text,text) to service_role;

notify pgrst,'reload schema';
commit;
