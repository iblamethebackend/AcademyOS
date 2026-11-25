begin;

create table public.academyos_marks_windows (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 class_id text not null check (length(class_id) between 1 and 64),
 teacher_member_id text not null check (length(teacher_member_id) between 1 and 64),
 subject text not null check (length(btrim(subject)) between 1 and 60),
 title text not null check (length(btrim(title)) between 3 and 120),
 opens_on date not null,
 closes_on date not null check (closes_on >= opens_on),
 max_score integer not null check (max_score between 1 and 1000),
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 submitted_at timestamptz,
 submitted_size integer check (submitted_size between 1 and 1000),
 revision integer not null default 1 check (revision > 0),
 check ((submitted_at is null) = (submitted_size is null))
);

create index academyos_marks_windows_school
 on public.academyos_marks_windows (workspace_id, created_at desc, id desc);
create index academyos_marks_windows_teacher
 on public.academyos_marks_windows (workspace_id, teacher_member_id, created_at desc, id desc);

create table public.academyos_marks_entries (
 window_id uuid not null references public.academyos_marks_windows(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 kind text not null check (kind in ('Score','Absent','Exempt')),
 score numeric(6,2) check (score between 0 and 1000),
 remark text not null default '' check (length(remark) <= 300),
 included_in_submission boolean not null default false,
 check ((kind = 'Score') = (score is not null)),
 primary key (window_id, student_id)
);

alter table public.academyos_marks_windows enable row level security;
alter table public.academyos_marks_entries enable row level security;
revoke all on public.academyos_marks_windows, public.academyos_marks_entries from public, anon, authenticated;
grant select, insert, update on public.academyos_marks_windows to service_role;
grant select, insert, delete on public.academyos_marks_entries to service_role;

create function public.academyos_marks_roster(p_configuration jsonb, p_class text)
returns table(student_id text)
language sql stable security invoker set search_path = ''
as $$
 select distinct student.value->>'id' from jsonb_array_elements(p_configuration->'students') student
 join (
  select roster.value
  from jsonb_array_elements(p_configuration->'classes') cls
  cross join lateral jsonb_array_elements_text(cls.value->'studentIds') roster
  where cls.value->>'id' = p_class
 ) ids on student.value->>'id' = ids.value;
$$;

create function public.academyos_manage_marks_window(
 p_workspace uuid, p_workspace_revision integer, p_id uuid, p_revision integer, p_action text,
 p_timezone text, p_details jsonb
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
 marks public.academyos_marks_windows;
 school_day date;
begin
 -- Director authorization and the chosen teaching assignment were checked at this revision.
 perform 1 from public.academyos_workspaces where id = p_workspace and revision = p_workspace_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reload marks windows and try again.';
 end if;

 school_day := timezone(p_timezone, clock_timestamp())::date;
 if p_action = 'create' and p_revision = 0 then
  if (p_details->>'opensOn')::date >= school_day then
   insert into public.academyos_marks_windows
    (id,workspace_id,class_id,teacher_member_id,subject,title,opens_on,closes_on,max_score)
   values (p_id,p_workspace,p_details->>'classId',p_details->>'teacherId',p_details->>'subject',p_details->>'title',
    (p_details->>'opensOn')::date,(p_details->>'closesOn')::date,(p_details->>'maxScore')::integer)
   on conflict (id) do nothing;
   if found then return; end if;
  end if;
  -- Reuse an ID if a create succeeded but its response was lost.
  if exists (
   select 1 from public.academyos_marks_windows where id = p_id and workspace_id = p_workspace
    and class_id = p_details->>'classId' and teacher_member_id = p_details->>'teacherId'
    and subject = p_details->>'subject' and title = p_details->>'title'
    and opens_on = (p_details->>'opensOn')::date and closes_on = (p_details->>'closesOn')::date
    and max_score = (p_details->>'maxScore')::integer
  ) then return; end if;
  raise exception using errcode = '40001', message = 'Choose a current opening date or reload marks windows.';
 end if;

 if p_action <> 'close' or p_action is null then
  raise exception using errcode = '22023', message = 'Choose a marks window action.';
 end if;
 select * into marks from public.academyos_marks_windows
 where id = p_id and workspace_id = p_workspace and revision = p_revision for update;
 if not found or marks.closed_at is not null or marks.submitted_at is not null or school_day > marks.closes_on then
  raise exception using errcode = '40001', message = 'This marks window changed or already closed. Reload and try again.';
 end if;
 update public.academyos_marks_windows set closed_at = clock_timestamp(), revision = revision + 1 where id = marks.id;
end;
$$;

create function public.academyos_save_marks(
 p_workspace uuid, p_workspace_revision integer, p_id uuid, p_revision integer, p_teacher text,
 p_timezone text, p_submit boolean, p_entries jsonb
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
 configuration jsonb;
 marks public.academyos_marks_windows;
 school_day date;
 roster text[];
begin
 select w.configuration into configuration from public.academyos_workspaces w
 where id = p_workspace and revision = p_workspace_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reload the marks sheet to refresh the roster.';
 end if;

 select * into marks from public.academyos_marks_windows where id = p_id and workspace_id = p_workspace
  and teacher_member_id = p_teacher and revision = p_revision for update;
 if not found then
  raise exception using errcode = '40001', message = 'This marks sheet changed. Reload it before saving.';
 end if;
 school_day := timezone(p_timezone, clock_timestamp())::date;
 if marks.submitted_at is not null or marks.closed_at is not null or school_day not between marks.opens_on and marks.closes_on then
  raise exception using errcode = '40001', message = 'The marks window is locked or outside its entry dates.';
 end if;

 select array(select student_id from public.academyos_marks_roster(configuration,marks.class_id)) into roster;
 if p_submit is null or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) > 1000 then
  raise exception using errcode = '22023', message = 'Check the marks entries.';
 end if;
 if (p_submit and (cardinality(roster) = 0 or cardinality(roster) <> jsonb_array_length(p_entries))) or exists (
  select 1 from jsonb_to_recordset(p_entries) as entry("studentId" text, kind text, score numeric, remark text)
  where "studentId" is null or not ("studentId" = any(roster)) or kind is null or kind not in ('Score','Absent','Exempt')
   or ((kind = 'Score') <> (score is not null)) or score < 0 or score > marks.max_score or score <> round(score,2)
   or remark is null or length(remark) > 300
 ) or (select count(distinct value->>'studentId') from jsonb_array_elements(p_entries)) <> jsonb_array_length(p_entries) then
  raise exception using errcode = '22023', message = 'Check the class roster, mark types and maximum score.';
 end if;

 -- Preserve earlier draft rows for students who moved out. They are excluded from current progress and views.
 delete from public.academyos_marks_entries where window_id = p_id and student_id = any(roster);
 insert into public.academyos_marks_entries (window_id,student_id,kind,score,remark,included_in_submission)
 select p_id,"studentId",kind,score,remark,p_submit
 from jsonb_to_recordset(p_entries) as entry("studentId" text, kind text, score numeric, remark text);

 update public.academyos_marks_windows
 set submitted_at = case when p_submit then clock_timestamp() end,
  submitted_size = case when p_submit then cardinality(roster) end,
  revision = revision + 1
 where id = p_id;
end;
$$;

create function public.academyos_marks_progress(p_workspace uuid, p_ids uuid[])
returns table(window_id uuid, completed integer, total integer)
language sql stable security invoker set search_path = ''
as $$
 select win.id, coalesce(win.submitted_size,progress.completed), coalesce(win.submitted_size,progress.total)
 from public.academyos_marks_windows win
 join public.academyos_workspaces school on school.id = win.workspace_id
 cross join lateral (
  select count(entry.student_id)::integer completed, count(*)::integer total
  from public.academyos_marks_roster(school.configuration,win.class_id) roster
  left join public.academyos_marks_entries entry on entry.window_id = win.id and entry.student_id = roster.student_id
  where win.submitted_size is null
 ) progress
 where win.workspace_id = p_workspace and win.id = any(p_ids);
$$;

revoke all on function public.academyos_marks_roster(jsonb,text),
 public.academyos_manage_marks_window(uuid,integer,uuid,integer,text,text,jsonb),
 public.academyos_save_marks(uuid,integer,uuid,integer,text,text,boolean,jsonb),
 public.academyos_marks_progress(uuid,uuid[]) from public, anon, authenticated;
grant execute on function public.academyos_marks_roster(jsonb,text),
 public.academyos_manage_marks_window(uuid,integer,uuid,integer,text,text,jsonb),
 public.academyos_save_marks(uuid,integer,uuid,integer,text,text,boolean,jsonb),
 public.academyos_marks_progress(uuid,uuid[]) to service_role;

commit;
