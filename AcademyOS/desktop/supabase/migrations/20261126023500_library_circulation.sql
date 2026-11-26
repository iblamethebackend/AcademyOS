begin;

create table public.academyos_library_books (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 title text not null check (length(btrim(title)) between 1 and 160),
 author text not null default '' check (length(author)<=120),
 isbn text check (isbn ~ '^(?:[0-9]{9}[0-9X]|[0-9]{13})$'),
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null,
 unique(workspace_id,id)
);
create index academyos_library_book_title on public.academyos_library_books(workspace_id,lower(title),id);

create table public.academyos_library_copies (
 id uuid primary key,
 workspace_id uuid not null,
 book_id uuid not null,
 code text not null check (length(btrim(code)) between 1 and 48),
 added_at timestamptz not null default now(),
 added_by uuid references auth.users(id) on delete set null,
 foreign key (workspace_id,book_id) references public.academyos_library_books(workspace_id,id) on delete cascade,
 unique(workspace_id,id)
);
create unique index academyos_library_copy_code on public.academyos_library_copies(workspace_id,lower(code));
create index academyos_library_copy_book on public.academyos_library_copies(workspace_id,book_id,lower(code),id);

create table public.academyos_library_loans (
 id uuid primary key,
 workspace_id uuid not null,
 copy_id uuid not null,
 student_id text not null check (length(student_id) between 1 and 64),
 student_name text not null,
 admission_number text not null,
 issued_at timestamptz not null default now(),
 issued_on date not null,
 due_on date not null check (due_on>=issued_on),
 issued_by uuid references auth.users(id) on delete set null,
 returned_at timestamptz,
 returned_on date check (returned_on>=issued_on),
 returned_by uuid references auth.users(id) on delete set null,
 check ((returned_at is null)=(returned_on is null)),
 foreign key (workspace_id,copy_id) references public.academyos_library_copies(workspace_id,id) on delete cascade
);
create unique index academyos_library_one_open_loan on public.academyos_library_loans(copy_id) where returned_at is null;
create index academyos_library_open_by_due on public.academyos_library_loans(workspace_id,due_on,id) where returned_at is null;
create index academyos_library_open_by_student on public.academyos_library_loans(workspace_id,student_id) where returned_at is null;
create index academyos_library_returns on public.academyos_library_loans(workspace_id,returned_at desc,id) where returned_at is not null;

alter table public.academyos_library_books enable row level security;
alter table public.academyos_library_copies enable row level security;
alter table public.academyos_library_loans enable row level security;
revoke all on public.academyos_library_books,public.academyos_library_copies,public.academyos_library_loans from public,anon,authenticated;
grant select,insert,update(title,author,isbn,revision) on public.academyos_library_books to service_role;
grant select,insert on public.academyos_library_copies to service_role;
grant select,insert,update(returned_at,returned_on,returned_by) on public.academyos_library_loans to service_role;

create function public.academyos_lock_library_borrower(p_workspace uuid,p_student text)
returns void language sql volatile security invoker set search_path=''
as $$
 select pg_advisory_xact_lock(hashtextextended('academyos:library-borrower:' || p_workspace::text || ':' || p_student,0));
$$;

create function public.academyos_update_library(
 p_workspace uuid,p_setup_revision integer,p_actor uuid,p_action text,p_id uuid,p_today date,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school jsonb;
 book public.academyos_library_books;
 copy public.academyos_library_copies;
 loan public.academyos_library_loans;
 borrower jsonb;
 book_title text:=btrim(p_values->>'title');
 book_author text:=btrim(coalesce(p_values->>'author',''));
 book_isbn text:=nullif(p_values->>'isbn','');
 copy_code text:=btrim(p_values->>'code');
 learner text:=p_values->>'studentId';
 due date:=(p_values->>'dueOn')::date;
begin
 select configuration into school from public.academyos_workspaces
 where id=p_workspace and revision=p_setup_revision for share;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Library circulation.'; end if;

 if p_action='add_book' then
  insert into public.academyos_library_books(id,workspace_id,title,author,isbn,created_by)
   values(p_id,p_workspace,book_title,book_author,book_isbn,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_library_books b where b.id=p_id and b.workspace_id=p_workspace
   and b.title=book_title and b.author=book_author and b.isbn is not distinct from book_isbn and b.created_by=p_actor) then return; end if;
  raise exception using errcode='40001',message='This title changed. Reload the catalogue.';
 elsif p_action='edit_book' then
  select * into book from public.academyos_library_books where id=p_id and workspace_id=p_workspace for update;
  if book.id is null then raise exception using errcode='22023',message='Choose a title from this school catalogue.'; end if;
  if book.title=book_title and book.author=book_author and book.isbn is not distinct from book_isbn then return; end if;
  if book.revision is distinct from (p_values->>'revision')::integer then
   raise exception using errcode='40001',message='This title changed. Reload the catalogue.';
  end if;
  update public.academyos_library_books set title=book_title,author=book_author,isbn=book_isbn,revision=revision+1 where id=p_id;
  return;
 elsif p_action='add_copy' then
  select * into book from public.academyos_library_books where id=(p_values->>'bookId')::uuid and workspace_id=p_workspace;
  if not found then raise exception using errcode='22023',message='Choose a title from this school catalogue.'; end if;
  insert into public.academyos_library_copies(id,workspace_id,book_id,code,added_by)
   values(p_id,p_workspace,book.id,copy_code,p_actor) on conflict(id) do nothing;
  if found or exists(select 1 from public.academyos_library_copies c where c.id=p_id and c.workspace_id=p_workspace
    and c.book_id=book.id and c.code=copy_code and c.added_by=p_actor) then return; end if;
  raise exception using errcode='40001',message='This copy changed. Reload the catalogue.';
 end if;

 if p_action='checkout' then
  select * into copy from public.academyos_library_copies where id=(p_values->>'copyId')::uuid and workspace_id=p_workspace;
  if not found then raise exception using errcode='22023',message='Choose a copy from this school library.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('academyos:library-copy:' || p_workspace::text || ':' || copy.id::text,0));
  if learner is null then raise exception using errcode='22023',message='Choose a student from the current roster.'; end if;
  perform public.academyos_lock_library_borrower(p_workspace,learner);
  if exists(select 1 from public.academyos_library_loans l where l.id=p_id and l.workspace_id=p_workspace
     and l.copy_id=copy.id and l.student_id=learner and l.due_on=due and l.issued_by=p_actor) then return; end if;
  if exists(select 1 from public.academyos_library_loans l where l.workspace_id=p_workspace and l.copy_id=copy.id and l.returned_at is null) then
   raise exception using errcode='40001',message='This copy is already on loan. Reload the catalogue.';
  end if;
  select s.value into borrower from jsonb_array_elements(school->'students') s where s.value->>'id'=learner;
  if not found then raise exception using errcode='22023',message='Choose a student from the current roster.'; end if;
  if p_today is null or due is null or due<p_today then
   raise exception using errcode='22023',message='Choose a due date on or after today.';
  end if;
  insert into public.academyos_library_loans(id,workspace_id,copy_id,student_id,student_name,admission_number,issued_on,due_on,issued_by)
   values(p_id,p_workspace,copy.id,learner,borrower->>'name',coalesce(borrower->>'admissionNo',''),p_today,due,p_actor)
   on conflict(id) do nothing;
  if not found then raise exception using errcode='40001',message='This checkout changed. Reload the catalogue.'; end if;
 elsif p_action='return' then
  select * into loan from public.academyos_library_loans where id=p_id and workspace_id=p_workspace;
  if not found then raise exception using errcode='22023',message='Choose a loan from this school library.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('academyos:library-copy:' || p_workspace::text || ':' || loan.copy_id::text,0));
  perform public.academyos_lock_library_borrower(p_workspace,loan.student_id);
  update public.academyos_library_loans set returned_at=now(),returned_on=greatest(p_today,issued_on),returned_by=p_actor
   where id=p_id and workspace_id=p_workspace and returned_at is null;
 else
  raise exception using errcode='22023',message='Choose a library action.';
 end if;
end;
$$;

create function public.academyos_library_records(
 p_workspace uuid,p_view text,p_page integer,p_query text,p_book uuid,p_today date
)
returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
 search text:=lower(coalesce(p_query,''));
begin
 if p_page is null or p_page not between 0 and 10000 or p_today is null then
  raise exception using errcode='22023',message='Choose a valid library page.';
 end if;
 if p_view='catalogue' then
  return (
   with page as (
    select b.id,b.title,b.author,b.isbn,b.revision,
     (select count(*) from public.academyos_library_copies c where c.workspace_id=p_workspace and c.book_id=b.id) as copies,
     (select count(*) from public.academyos_library_copies c join public.academyos_library_loans l
      on l.workspace_id=c.workspace_id and l.copy_id=c.id and l.returned_at is null
      where c.workspace_id=p_workspace and c.book_id=b.id) as "onLoan"
    from public.academyos_library_books b where b.workspace_id=p_workspace
     and (search='' or strpos(lower(concat_ws(' ',b.title,b.author,b.isbn)),search)>0 or exists(
      select 1 from public.academyos_library_copies c where c.workspace_id=p_workspace and c.book_id=b.id and strpos(lower(c.code),search)>0
     ))
    order by lower(b.title),b.id limit 21 offset p_page*20
   )
   select jsonb_build_object('records',coalesce((select jsonb_agg(to_jsonb(p) order by lower(p.title),p.id)
    from (select * from page limit 20) p),'[]'::jsonb),'hasMore',(select count(*)>20 from page))
  );
 elsif p_view='copies' then
  return (
   with page as (
    select c.id,c.code,l.due_on as "dueOn"
    from public.academyos_library_copies c left join public.academyos_library_loans l
     on l.workspace_id=c.workspace_id and l.copy_id=c.id and l.returned_at is null
    where c.workspace_id=p_workspace and c.book_id=p_book and (search='' or strpos(lower(c.code),search)>0)
    order by lower(c.code),c.id limit 21 offset p_page*20
   )
   select jsonb_build_object('records',coalesce((select jsonb_agg(to_jsonb(p) order by lower(p.code),p.id)
    from (select * from page limit 20) p),'[]'::jsonb),'hasMore',(select count(*)>20 from page))
  );
 elsif p_view in ('loans','overdue','history') then
  return (
   with matching as (
    select l.id,b.title,c.code,l.student_name as "studentName",l.admission_number as "admissionNumber",
     l.issued_on as "issuedOn",l.due_on as "dueOn",l.returned_on as "returnedOn",
     (l.returned_at is null and l.due_on<p_today) as overdue,
     case when p_view='history' then l.returned_at end as "returnSort"
    from public.academyos_library_loans l
    join public.academyos_library_copies c on c.workspace_id=l.workspace_id and c.id=l.copy_id
    join public.academyos_library_books b on b.workspace_id=c.workspace_id and b.id=c.book_id
    where l.workspace_id=p_workspace
     and (case when p_view='history' then l.returned_at is not null else l.returned_at is null end)
     and (p_view<>'overdue' or l.due_on<p_today)
     and (search='' or strpos(lower(concat_ws(' ',b.title,c.code,l.student_name,l.admission_number)),search)>0)
   ), page as (
    select * from matching order by "returnSort" desc nulls last,"dueOn",id limit 21 offset p_page*20
   )
   select jsonb_build_object('records',coalesce((select jsonb_agg(to_jsonb(p)-'returnSort' order by p."returnSort" desc nulls last,p."dueOn",p.id)
     from (select * from page limit 20) p),'[]'::jsonb),'hasMore',(select count(*)>20 from page))
  );
 end if;
 raise exception using errcode='22023',message='Choose a library view.';
end;
$$;

revoke all on function public.academyos_lock_library_borrower(uuid,text),
 public.academyos_update_library(uuid,integer,uuid,text,uuid,date,jsonb),
 public.academyos_library_records(uuid,text,integer,text,uuid,date) from public,anon,authenticated;
grant execute on function public.academyos_lock_library_borrower(uuid,text),
 public.academyos_update_library(uuid,integer,uuid,text,uuid,date,jsonb),
 public.academyos_library_records(uuid,text,integer,text,uuid,date) to service_role;

create or replace function public.academyos_update_certificate(
 p_workspace uuid,p_setup_revision integer,p_id uuid,p_revision integer,p_actor uuid,p_role text,p_member text,
 p_action text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 school public.academyos_workspaces;
 request public.academyos_certificates;
 student jsonb;
 campus jsonb;
 decision_actor text;
 student_id_value text;
 kind_value text := p_values->>'kind';
 note_value text := coalesce(p_values->>'note','');
 today date := (p_values->>'today')::date;
 departure date := (p_values->>'departureOn')::date;
 serial_value integer;
begin
 -- Fee mutations take a shared workspace lock. Clearance and issuance take an
 -- exclusive lock so a new charge or reversal cannot race the no-dues check.
 if p_action in ('clear_finance','issue') then
  select * into school from public.academyos_workspaces
   where id=p_workspace and revision=p_setup_revision for update;
 else
  select * into school from public.academyos_workspaces
   where id=p_workspace and revision=p_setup_revision for share;
 end if;
 if school.id is null then
  raise exception using errcode='40001',message='School setup changed. Reload certificates and try again.';
 end if;

 if p_action='request' then
  if p_role='guardian' then
   select l.student_id into student_id_value from public.academyos_family_links l
    where l.id=(p_values->>'link')::uuid and l.workspace_id=p_workspace and l.user_id=p_actor
     and l.email=p_values->>'email' and l.role='guardian' and l.accepted_at is not null and l.revoked_at is null
     and school.configuration->'brand'->'parentPortal'='true'::jsonb for share;
  elsif p_role='Front office' then
   student_id_value := p_values->>'studentId';
  end if;
  if student_id_value is null then
   raise exception using errcode='22023',message='Choose a student linked to your account.';
  end if;
  if exists(select 1 from public.academyos_certificates c where c.id=p_id and c.workspace_id=p_workspace
    and c.student_id=student_id_value and c.requested_by=p_actor and c.kind=kind_value and c.note=note_value) then return; end if;
  campus := public.academyos_certificate_campus(school.configuration,student_id_value);
  select s.value into student from jsonb_array_elements(school.configuration->'students') s
   where s.value->>'id'=student_id_value;
  if student is null or campus is null or coalesce(btrim(student->>'admissionNo'),'')='' then
   raise exception using errcode='22023',message='The student needs an admission number and a campus assignment before a certificate can be requested.';
  end if;
  insert into public.academyos_certificates (id,workspace_id,student_id,campus_id,student_label,admission_number,kind,note,requested_by)
   values (p_id,p_workspace,student_id_value,campus->>'id',student->>'name',student->>'admissionNo',kind_value,note_value,p_actor)
   on conflict(id) do nothing;
  if not found and not exists(select 1 from public.academyos_certificates c where c.id=p_id and c.workspace_id=p_workspace
    and c.student_id=student_id_value and c.requested_by=p_actor and c.kind=kind_value and c.note=note_value) then
   raise exception using errcode='40001',message='The certificate request ID is already in use. Start a new request.';
  end if;
  return;
 end if;

 select * into request from public.academyos_certificates where id=p_id and workspace_id=p_workspace for update;
 if request.id is null or request.revision<>p_revision then
  raise exception using errcode='40001',message='This certificate request changed. Reload the register and try again.';
 end if;
 if p_action in ('approve','decline') then
  decision_actor:=public.academyos_require_approval_actor(p_workspace,school.configuration,p_actor,p_member,p_role,request.campus_id,'certificate');
 end if;

 if (p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null)
  or (p_action='issue' and p_role='Front office' and request.status='approved') then
  if exists(select 1 from public.academyos_fee_charges c where c.workspace_id=p_workspace and c.student_id=request.student_id
    and c.amount>(select coalesce(sum(r.amount),0) from public.academyos_fee_receipts r
      where r.charge_id=c.id and r.reversed_at is null)) then
   raise exception using errcode='22023',message='There is an outstanding fee balance. Ask Finance to clear the balance before continuing.';
  end if;
 end if;

 -- Transfer clearance and checkout serialize on the student. Issuance holds an exclusive workspace lock.
 if request.kind='transfer' and ((p_action='clear_library' and p_role='Library' and request.status='requested' and request.library_at is null)
   or (p_action='issue' and p_role='Front office' and request.status='approved')) then
  perform public.academyos_lock_library_borrower(p_workspace,request.student_id);
  if exists(select 1 from public.academyos_library_loans l where l.workspace_id=p_workspace
    and l.student_id=request.student_id and l.returned_at is null) then
   raise exception using errcode='22023',message='This student has open library loans. Return the books before continuing.';
  end if;
 end if;

 if p_action='clear_finance' and p_role='Finance' and request.status='requested' and request.finance_at is null then
  update public.academyos_certificates set finance_at=now(),finance_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action='clear_library' and p_role='Library' and request.status='requested' and request.library_at is null then
  update public.academyos_certificates set library_at=now(),library_by=p_actor,revision=revision+1 where id=p_id;
 elsif p_action in ('approve','decline') and decision_actor is not null and request.status='requested'
   and request.finance_at is not null and request.library_at is not null then
  if (public.academyos_certificate_campus(school.configuration,request.student_id)->>'id') is distinct from request.campus_id then
   raise exception using errcode='22023',message='The student’s campus changed. Ask Front Office to start a new request.';
  end if;
  if p_action='decline' and length(btrim(note_value))<5 then
   raise exception using errcode='22023',message='Enter a brief reason for declining the request.';
  end if;
  update public.academyos_certificates set status=case when p_action='approve' then 'approved' else 'declined' end,
   decided_at=now(),decided_by=p_actor,approver=decision_actor,approver_role=p_role,decision_note=nullif(note_value,''),revision=revision+1
   where id=p_id;
  insert into public.academyos_approval_events(workspace_id,campus_id,workflow,target_id,action,title,subject,actor_id,actor_role,actor_name,note)
  values(p_workspace,request.campus_id,'certificate',p_id,p_action,
   case when request.kind='transfer' then 'Transfer certificate' else 'Bonafide certificate' end,request.student_label,
   p_actor,p_role,decision_actor,nullif(note_value,''));
 elsif p_action='cancel' and p_role='Front office' and request.status in ('requested','approved') then
  update public.academyos_certificates set status='cancelled',cancelled_by=p_actor,cancelled_at=now(),revision=revision+1 where id=p_id;
 elsif p_action='issue' and p_role='Front office' and request.status='approved' then
  if today is null or (request.kind='transfer' and (departure is null or departure>today)) then
   raise exception using errcode='22023',message='Enter a leaving date on or before today.';
  end if;
  campus := public.academyos_certificate_campus(school.configuration,request.student_id);
  select s.value into student from jsonb_array_elements(school.configuration->'students') s
   where s.value->>'id'=request.student_id;
  if student is null or campus->>'id' is distinct from request.campus_id
     or coalesce(btrim(student->>'admissionNo'),'')='' then
   raise exception using errcode='22023',message='The student’s roster or campus changed. Start a new request with the current details.';
  end if;
  select coalesce(max(c.serial),0)+1 into serial_value from public.academyos_certificates c where c.workspace_id=p_workspace;
  update public.academyos_certificates set status='issued',serial=serial_value,issued_on=today,issued_by=p_actor,
   departure_on=case when request.kind='transfer' then departure end,revision=revision+1,
   document=jsonb_build_object('school',school.school_name,'campus',campus->>'name','name',student->>'name',
    'grade',student->>'grade','admissionNo',student->>'admissionNo','schoolYear',school.configuration->'academic'->>'name')
   where id=p_id;
 else
  raise exception using errcode='22023',message='This action is unavailable at the current stage.';
 end if;
end;
$$;

commit;
