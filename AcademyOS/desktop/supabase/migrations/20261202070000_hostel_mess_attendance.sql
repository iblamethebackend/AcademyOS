begin;

create table public.academyos_hostel_mess_attendance (
 workspace_id uuid not null,
 campus_id text not null,
 student_id text not null,
 assignment_id uuid not null,
 school_date date not null,
 meal text not null check (meal in ('breakfast','lunch','dinner')),
 status text not null check (status in ('present','absent')),
 revision integer not null default 1 check (revision>0),
 marked_by uuid not null,
 marked_at timestamptz not null default clock_timestamp(),
 primary key(workspace_id,campus_id,school_date,meal,student_id),
 foreign key(workspace_id,campus_id,student_id,assignment_id)
  references public.academyos_hostel_assignments(workspace_id,campus_id,student_id,id) on delete cascade
);

alter table public.academyos_hostel_mess_attendance enable row level security;
revoke all on public.academyos_hostel_mess_attendance from public,anon,authenticated,service_role;
grant select,insert,update(status,revision,marked_by,marked_at)
 on public.academyos_hostel_mess_attendance to service_role;

create function public.academyos_read_hostel_mess_attendance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_date date,p_meal text,p_page integer
)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assigned text[]:=array(select public.academyos_approval_campuses(school.configuration,p_member));
begin
 if p_campus is not null then
  if not (p_campus=any(assigned)) then
   raise exception using errcode='42501',message='Choose a campus assigned to you.';
  end if;
  assigned:=array[p_campus];
 end if;
 if p_date is null or p_meal is null or p_meal not in ('breakfast','lunch','dinner')
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid meal attendance view.';
 end if;

 return (
  with active as materialized (
   select a.id,a.campus_id,a.student_id,a.room_id
   from public.academyos_hostel_assignments a
   where a.workspace_id=p_workspace and a.campus_id=any(assigned) and a.released_at is null
  ), marks as materialized (
   select m.campus_id,m.student_id,m.meal,m.status,m.revision
   from public.academyos_hostel_mess_attendance m
   where m.workspace_id=p_workspace and m.campus_id=any(assigned) and m.school_date=p_date
  ), enrolled as materialized (
   select k.campus_id,k.student_id,student->>'name' as name,nullif(student->>'admissionNo','') as reference
   from (
    select campus_id,student_id from active
    union
    select campus_id,student_id from marks
   ) k
   join jsonb_array_elements(school.configuration->'students') student on student->>'id'=k.student_id
   where public.academyos_certificate_campus(school.configuration,k.student_id)->>'id'=k.campus_id
  ), meals(meal) as (
   values ('breakfast'),('lunch'),('dinner')
  ), counts as (
   select meals.meal,count(*) filter(where m.status='present') as present,
    count(*) filter(where m.status='absent') as absent,
    count(*) filter(where m.status is null and a.id is not null) as unmarked
   from meals
   left join enrolled s on true
   left join active a on a.campus_id=s.campus_id and a.student_id=s.student_id
   left join marks m on m.campus_id=s.campus_id and m.student_id=s.student_id and m.meal=meals.meal
   group by meals.meal
  ), visible as (
   select s.campus_id,s.student_id,s.name,s.reference,a.id as assignment_id,r.name as room_name,
    m.status,coalesce(m.revision,0) as revision
   from enrolled s
   left join active a on a.campus_id=s.campus_id and a.student_id=s.student_id
   left join public.academyos_hostel_rooms r on r.workspace_id=p_workspace and r.id=a.room_id
   left join marks m on m.campus_id=s.campus_id and m.student_id=s.student_id and m.meal=p_meal
   where a.id is not null or m.status is not null
   order by lower(s.name),s.campus_id,s.student_id limit 21 offset p_page::bigint*20
  ), numbered as (
   select *,row_number() over(order by lower(name),campus_id,student_id) n from visible
  )
  select jsonb_build_object(
   'date',p_date,
   'campuses',coalesce((select jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id')
    from jsonb_array_elements(school.configuration->'campuses') c where c->>'id'=any(assigned)),'[]'),
   'counts',(select jsonb_object_agg(meal,jsonb_build_object('present',present,'absent',absent,'unmarked',unmarked)) from counts),
   'records',coalesce((select jsonb_agg(jsonb_build_object(
    'studentId',student_id,'campusId',campus_id,'name',name,'reference',reference,'assignmentId',assignment_id,
    'roomName',room_name,'status',status,'revision',revision
   ) order by n) from numbered where n<=20),'[]'),
   'hasMore',exists(select 1 from numbered where n>20)
  )
 );
end;
$$;

create function public.academyos_mark_hostel_mess_attendance(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_assignment uuid,p_date date,
 p_meal text,p_status text,p_expected integer
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces:=public.academyos_hostel_scope(p_workspace,p_revision,p_actor,p_member);
 assignment public.academyos_hostel_assignments;
 saved public.academyos_hostel_mess_attendance;
begin
 if p_assignment is null or p_date is null or not isfinite(p_date) or p_meal is null or p_status is null
  or p_meal not in ('breakfast','lunch','dinner') or p_status not in ('present','absent')
  or p_expected is null or p_expected not between 0 and 2147483646 then
  raise exception using errcode='22023',message='Choose a meal and mark the student present or absent.';
 end if;

 select * into assignment from public.academyos_hostel_assignments a
 where a.id=p_assignment and a.workspace_id=p_workspace and a.released_at is null
  and a.campus_id in (select public.academyos_approval_campuses(school.configuration,p_member)) for share;
 if not found or not exists (
  select 1 from public.academyos_department_asset_borrowers(
   school.configuration,assignment.campus_id,'student','',assignment.student_id)
 ) then raise exception using errcode='42501',message='Choose a student with an active bed assignment at your campus.'; end if;

 if p_expected=0 then
  insert into public.academyos_hostel_mess_attendance(workspace_id,campus_id,student_id,assignment_id,school_date,meal,status,marked_by)
  values(p_workspace,assignment.campus_id,assignment.student_id,assignment.id,p_date,p_meal,p_status,p_actor)
  on conflict(workspace_id,campus_id,school_date,meal,student_id) do nothing;
  if found then return; end if;
 end if;

 select * into saved from public.academyos_hostel_mess_attendance m
 where m.workspace_id=p_workspace and m.campus_id=assignment.campus_id
  and m.school_date=p_date and m.meal=p_meal and m.student_id=assignment.student_id for update;
 if found and saved.status=p_status
  and (saved.revision=p_expected or (saved.revision=p_expected+1 and saved.marked_by=p_actor)) then return; end if;
 if saved.revision is distinct from p_expected then
  raise exception using errcode='40001',message='This attendance mark changed. Review the updated roster and try again.';
 end if;

 update public.academyos_hostel_mess_attendance m
 set status=p_status,revision=m.revision+1,marked_by=p_actor,marked_at=clock_timestamp()
 where m.workspace_id=p_workspace and m.campus_id=assignment.campus_id
  and m.school_date=p_date and m.meal=p_meal and m.student_id=assignment.student_id;
end;
$$;

revoke all on function public.academyos_read_hostel_mess_attendance(uuid,integer,uuid,text,text,date,text,integer),
 public.academyos_mark_hostel_mess_attendance(uuid,integer,uuid,text,uuid,date,text,text,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_hostel_mess_attendance(uuid,integer,uuid,text,text,date,text,integer),
 public.academyos_mark_hostel_mess_attendance(uuid,integer,uuid,text,uuid,date,text,text,integer) to service_role;

notify pgrst,'reload schema';
commit;
