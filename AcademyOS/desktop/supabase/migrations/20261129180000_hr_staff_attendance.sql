begin;

create table public.academyos_hr_staff_attendance (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null,
 member_id text not null,
 staff_name text not null,
 staff_role text not null,
 school_date date not null,
 mark text not null check (mark in ('present','absent','unmarked')),
 revision integer not null default 1 check (revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 primary key(workspace_id,campus_id,school_date,member_id)
);

alter table public.academyos_hr_staff_attendance enable row level security;
revoke all on public.academyos_hr_staff_attendance from public,anon,authenticated,service_role;
grant select,insert,update(mark,revision,updated_at,updated_by) on public.academyos_hr_staff_attendance to service_role;

create index academyos_hr_leave_approved_dates
 on public.academyos_hr_leave_requests(workspace_id,starts_on,ends_on,member_id)
 where status='approved';

-- Use the same working-day rules as leave booking. Approved leave follows the staff member across assigned campuses.
create function public.academyos_hr_approved_leave_on(p_workspace uuid,p_config jsonb,p_day date)
returns table(member_id text) language sql stable security invoker set search_path='' as $$
 select distinct r.member_id
 from public.academyos_hr_leave_requests r
 where r.workspace_id=p_workspace and r.status='approved' and r.starts_on<=p_day and r.ends_on>=p_day
  and (p_config->'academic'->'week') ? (array['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])[extract(isodow from p_day)::integer]
  and not exists(select 1 from jsonb_array_elements(p_config->'academic'->'holidays') h where h->>'date'=p_day::text);
$$;

create function public.academyos_read_hr_coverage(p_workspace uuid,p_revision integer,p_day date)
returns text[] language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload substitutions.'; end if;
 return coalesce((select array_agg(l.member_id) from public.academyos_hr_approved_leave_on(p_workspace,config,p_day) l),array[]::text[]);
end;
$$;

create function public.academyos_read_hr_attendance(
 p_workspace uuid,p_revision integer,p_member text,p_campus text,p_day date,p_query text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 config jsonb;
 campuses jsonb;
 selected_campus text;
begin
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload staff attendance.'; end if;
 if p_member is null or p_day is null or p_query is null or length(p_query)>100 or
    p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid staff attendance view.';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]')
 into campuses from jsonb_array_elements(config->'campuses') c
 where c->>'id' in (select public.academyos_approval_campuses(config,p_member));
 if p_campus is not null and not exists(select 1 from jsonb_array_elements(campuses) c where c->>'id'=p_campus) then
  raise exception using errcode='42501',message='Choose one of your assigned campuses.';
 end if;
 selected_campus:=coalesce(p_campus,campuses->0->>'id');

 return (
  with current_roster as (
   select m->>'id' as id,m->>'name' as name,m->>'role' as role,
    case when l.member_id is not null then 'on_leave' else coalesce(a.mark,'unmarked') end as status,
    coalesce(a.revision,0) as revision,true as editable
   from jsonb_array_elements(config->'members') m
   left join public.academyos_hr_approved_leave_on(p_workspace,config,p_day) l on l.member_id=m->>'id'
   left join public.academyos_hr_staff_attendance a
    on a.workspace_id=p_workspace and a.campus_id=selected_campus and a.school_date=p_day and a.member_id=m->>'id'
   where m->>'status'='Active'
    and selected_campus in (select public.academyos_approval_campuses(config,m->>'id'))
  ), roster as (
   select * from current_roster
   union all
   select a.member_id,a.staff_name,a.staff_role,
    case when l.member_id is not null then 'on_leave' else a.mark end,a.revision,false
   from public.academyos_hr_staff_attendance a
   left join public.academyos_hr_approved_leave_on(p_workspace,config,p_day) l on l.member_id=a.member_id
   where a.workspace_id=p_workspace and a.campus_id=selected_campus and a.school_date=p_day
    and not exists(select 1 from current_roster r where r.id=a.member_id)
  ), visible as (
   select *,row_number() over(order by lower(name),id) as n from (
    select * from roster where strpos(lower(concat_ws(' ',name,role)),lower(p_query))>0
    order by lower(name),id limit 21 offset p_page::bigint*20
   ) page
  )
  select jsonb_build_object('campuses',campuses,'campusId',selected_campus,'date',p_day,
   'counts',(select jsonb_build_object('present',count(*) filter(where status='present'),
    'absent',count(*) filter(where status='absent'),'on_leave',count(*) filter(where status='on_leave'),
    'unmarked',count(*) filter(where status='unmarked')) from roster),
   'hasMore',(select count(*)>20 from visible),
   'records',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'name',name,'role',role,'status',status,'revision',revision,'editable',editable
   ) order by n) filter(where n<=20),'[]') from visible))
 );
end;
$$;

create function public.academyos_write_hr_attendance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_staff text,
 p_day date,p_today date,p_mark text,p_mark_revision integer
) returns void language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
 staff jsonb;
 existing public.academyos_hr_staff_attendance%rowtype;
begin
 -- Shared with leave decisions and timetable updates to serialize decisions about the same school.
 select configuration into config from public.academyos_workspaces where id=p_workspace and revision=p_revision for no key update;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload staff attendance.'; end if;
 select m into staff from jsonb_array_elements(config->'members') m where m->>'id'=p_staff and m->>'status'='Active';
 if p_actor is null or p_campus is null or
    not exists(select 1 from public.academyos_approval_campuses(config,p_member) c where c=p_campus) or
    not exists(select 1 from public.academyos_approval_campuses(config,p_staff) c where c=p_campus) or
    staff is null then
  raise exception using errcode='42501',message='Choose active staff at one of your assigned campuses.';
 end if;
 if p_day is null or p_today is null or p_day>p_today or p_mark is null or p_mark not in ('present','absent','unmarked')
    or p_mark_revision is null or p_mark_revision<0 then
  raise exception using errcode='22023',message='Enter a valid attendance mark for today or an earlier date.';
 end if;
 if exists(select 1 from public.academyos_hr_approved_leave_on(p_workspace,config,p_day) l where l.member_id=p_staff) then
  raise exception using errcode='40001',message='This staff member is on approved leave. Reload attendance.';
 end if;
 select * into existing from public.academyos_hr_staff_attendance a
 where a.workspace_id=p_workspace and a.campus_id=p_campus and a.school_date=p_day and a.member_id=p_staff;
 if coalesce(existing.revision,0)<>p_mark_revision then
  if existing.revision-1=p_mark_revision and existing.mark=p_mark and existing.updated_by=p_actor then return; end if;
  raise exception using errcode='40001',message='This attendance mark changed. Reload before saving.';
 end if;
 if coalesce(existing.mark,'unmarked')=p_mark then return; end if;
 insert into public.academyos_hr_staff_attendance(workspace_id,campus_id,school_date,member_id,staff_name,staff_role,mark,updated_by)
 values(p_workspace,p_campus,p_day,p_staff,staff->>'name',staff->>'role',p_mark,p_actor)
 on conflict(workspace_id,campus_id,school_date,member_id) do update set mark=excluded.mark,
  revision=academyos_hr_staff_attendance.revision+1,updated_by=p_actor,updated_at=now();
end;
$$;

create function public.academyos_check_cover_leave()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 config jsonb;
begin
 select configuration into config from public.academyos_workspaces where id=new.workspace_id;
 if exists(select 1 from public.academyos_hr_approved_leave_on(new.workspace_id,config,new.school_date) l
  where l.member_id=new.cover_teacher_member_id) then
  raise exception using errcode='22023',message='This teacher is on approved leave. Choose another substitute.';
 end if;
 return new;
end;
$$;

create trigger academyos_check_cover_leave before update of cover_teacher_member_id on public.academyos_timetable_periods
 for each row when (new.cover_teacher_member_id is not null and new.cover_teacher_member_id is distinct from old.cover_teacher_member_id)
 execute function public.academyos_check_cover_leave();

revoke execute on function public.academyos_hr_approved_leave_on(uuid,jsonb,date),
 public.academyos_read_hr_coverage(uuid,integer,date),
 public.academyos_read_hr_attendance(uuid,integer,text,text,date,text,integer),
 public.academyos_write_hr_attendance(uuid,integer,uuid,text,text,text,date,date,text,integer),
 public.academyos_check_cover_leave() from public,anon,authenticated;

grant execute on function public.academyos_hr_approved_leave_on(uuid,jsonb,date),
 public.academyos_read_hr_coverage(uuid,integer,date),
 public.academyos_read_hr_attendance(uuid,integer,text,text,date,text,integer),
 public.academyos_write_hr_attendance(uuid,integer,uuid,text,text,text,date,date,text,integer),
 public.academyos_check_cover_leave() to service_role;

notify pgrst,'reload schema';
commit;
