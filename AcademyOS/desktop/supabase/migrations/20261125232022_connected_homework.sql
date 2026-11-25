begin;

create table public.academyos_homework (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 teacher_member_id text not null check (length(teacher_member_id) between 1 and 64),
 class_id text not null check (length(class_id) between 1 and 64),
 subject text not null check (length(btrim(subject)) between 1 and 60),
 title text not null check (length(btrim(title)) between 3 and 120),
 instructions text not null check (length(btrim(instructions)) between 1 and 3000),
 due_date date not null,
 max_points integer not null check (max_points between 1 and 1000),
 status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
 revision integer not null default 1 check (revision > 0),
 created_at timestamptz not null default now(),
 published_at timestamptz,
 check ((status = 'draft') = (published_at is null))
);

create index academyos_homework_teacher_class
 on public.academyos_homework (workspace_id, teacher_member_id, class_id, subject, created_at desc, id desc);
create index academyos_homework_workspace_class
 on public.academyos_homework (workspace_id, class_id, due_date) where published_at is not null;

create table public.academyos_homework_reviews (
 homework_id uuid not null references public.academyos_homework(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 status text not null check (status in ('not_received','received','graded')),
 score integer check (score between 0 and 1000),
 feedback text not null default '' check (length(feedback) <= 2000),
 revision integer not null default 1 check (revision > 0),
 updated_at timestamptz not null default now(),
 check ((status = 'graded') = (score is not null)),
 check (status = 'graded' or feedback = ''),
 primary key (homework_id, student_id)
);

alter table public.academyos_homework enable row level security;
alter table public.academyos_homework_reviews enable row level security;
revoke all on public.academyos_homework, public.academyos_homework_reviews from public, anon, authenticated;
grant select, insert, update on public.academyos_homework, public.academyos_homework_reviews to service_role;

create function public.academyos_write_homework(
 p_workspace uuid, p_workspace_revision integer, p_teacher_member text, p_homework uuid,
 p_revision integer, p_action text, p_draft jsonb
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
 assignment public.academyos_homework;
begin
 -- The server checks verified membership and class/subject access at this revision.
 perform 1 from public.academyos_workspaces
 where id = p_workspace and revision = p_workspace_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reload homework and try again.';
 end if;

 if p_revision = 0 and p_action = 'save' then
  insert into public.academyos_homework
   (id, workspace_id, teacher_member_id, class_id, subject, title, instructions, due_date, max_points)
  values (p_homework, p_workspace, p_teacher_member, p_draft->>'classId', p_draft->>'subject',
   p_draft->>'title', p_draft->>'instructions', (p_draft->>'dueDate')::date, (p_draft->>'maxPoints')::integer)
  on conflict (id) do nothing;
  if found then
   return;
  end if;
  -- The client reuses the ID when retrying a create whose response was lost.
  if exists (
   select 1 from public.academyos_homework
   where id = p_homework and workspace_id = p_workspace and teacher_member_id = p_teacher_member
    and revision = 1 and class_id = p_draft->>'classId' and subject = p_draft->>'subject'
    and title = p_draft->>'title' and instructions = p_draft->>'instructions'
    and due_date = (p_draft->>'dueDate')::date and max_points = (p_draft->>'maxPoints')::integer
  ) then
   return;
  end if;
  raise exception using errcode = '40001', message = 'This homework already exists. Reload the list to find it.';
 end if;

 select * into assignment from public.academyos_homework
 where id = p_homework and workspace_id = p_workspace and teacher_member_id = p_teacher_member
   and revision = p_revision
 for update;
 if not found then
  raise exception using errcode = '40001', message = 'This homework changed. Reopen it to load the latest version.';
 end if;

 if p_action = 'save' and assignment.status = 'draft' then
  update public.academyos_homework
  set class_id = p_draft->>'classId', subject = p_draft->>'subject',
   title = p_draft->>'title', instructions = p_draft->>'instructions',
   due_date = (p_draft->>'dueDate')::date, max_points = (p_draft->>'maxPoints')::integer, revision = revision + 1
  where id = assignment.id;
 elsif p_action = 'publish' and assignment.status = 'draft' then
  update public.academyos_homework
  set status = 'published', published_at = now(), revision = revision + 1
  where id = assignment.id;
 elsif p_action = 'close' and assignment.status = 'published' then
  update public.academyos_homework
  set status = 'closed', revision = revision + 1
  where id = assignment.id;
 else
  raise exception using errcode = '40001', message = 'This action is unavailable for the current homework status.';
 end if;
end;
$$;

create function public.academyos_review_homework(
 p_workspace uuid, p_workspace_revision integer, p_teacher_member text, p_homework uuid,
 p_student text, p_revision integer, p_status text, p_score integer, p_feedback text
)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
 assignment public.academyos_homework;
begin
 -- The server also verifies that the student is on the class roster at this revision.
 perform 1 from public.academyos_workspaces
 where id = p_workspace and revision = p_workspace_revision for share;
 if not found then
  raise exception using errcode = '40001', message = 'School setup changed. Reopen this homework to refresh the roster.';
 end if;

 select * into assignment from public.academyos_homework
 where id = p_homework and workspace_id = p_workspace and teacher_member_id = p_teacher_member
  and status in ('published','closed')
 for share;
 if not found then
  raise exception using errcode = '40001', message = 'Publish this homework before recording work.';
 end if;
 if p_score > assignment.max_points then
  raise exception using errcode = '22023', message = 'The score exceeds the maximum for this homework.';
 end if;

 if p_revision = 0 then
  insert into public.academyos_homework_reviews (homework_id, student_id, status, score, feedback)
  values (p_homework, p_student, p_status, p_score, p_feedback)
  on conflict (homework_id, student_id) do nothing;
 else
  update public.academyos_homework_reviews
  set status = p_status, score = p_score, feedback = p_feedback, revision = revision + 1, updated_at = now()
  where homework_id = p_homework and student_id = p_student and revision = p_revision;
 end if;
 if not found then
  raise exception using errcode = '40001', message = 'This review changed. Reopen it to load the latest version.';
 end if;
end;
$$;

revoke all on function public.academyos_write_homework(uuid,integer,text,uuid,integer,text,jsonb),
 public.academyos_review_homework(uuid,integer,text,uuid,text,integer,text,integer,text) from public, anon, authenticated;
grant execute on function public.academyos_write_homework(uuid,integer,text,uuid,integer,text,jsonb),
 public.academyos_review_homework(uuid,integer,text,uuid,text,integer,text,integer,text) to service_role;

commit;
