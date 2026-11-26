begin;

create function public.academyos_family_library(
 p_link uuid,p_user uuid,p_email text,p_revision integer,p_view text,p_query text,p_page integer,p_today date
)
returns jsonb language sql stable security invoker set search_path=''
as $$
 with access as (
  select link.workspace_id,link.student_id
  from public.academyos_family_links link
  join public.academyos_workspaces school on school.id=link.workspace_id and school.revision=p_revision
  where link.id=p_link and link.user_id=p_user and link.email=p_email
   and link.accepted_at is not null and link.revoked_at is null
   and p_page between 0 and 10000 and p_today is not null
   and p_view in ('loans','catalogue')
   and exists (
    select 1 from jsonb_array_elements(school.configuration->'students') student
    where student.value->>'id'=link.student_id
   )
   and ((link.role='guardian' and p_view='loans' and school.configuration->'brand'->'parentPortal'='true'::jsonb)
    or (link.role='student' and school.configuration->'brand'->'studentPortal'='true'::jsonb))
 ), page as (
  (
   select loan.id,loan.due_on,null::text as title_sort,
    jsonb_build_object('id',loan.id,'title',book.title,'author',book.author,'dueOn',loan.due_on) as record
   from access
   join public.academyos_library_loans loan on loan.workspace_id=access.workspace_id and loan.student_id=access.student_id
   join public.academyos_library_copies copy on copy.workspace_id=loan.workspace_id and copy.id=loan.copy_id
   join public.academyos_library_books book on book.workspace_id=copy.workspace_id and book.id=copy.book_id
   where p_view='loans' and loan.returned_at is null
   order by loan.due_on,loan.id limit 21 offset greatest(0,least(p_page,10000))*20
  )
  union all
  (
   select book.id,null::date,lower(book.title),
    jsonb_build_object('id',book.id,'title',book.title,'author',book.author,'available',exists (
     select 1 from public.academyos_library_copies copy
     where copy.workspace_id=book.workspace_id and copy.book_id=book.id and not exists (
      select 1 from public.academyos_library_loans loan
      where loan.workspace_id=copy.workspace_id and loan.copy_id=copy.id and loan.returned_at is null
     )
    ))
   from access
   join public.academyos_library_books book on book.workspace_id=access.workspace_id
   where p_view='catalogue' and (coalesce(p_query,'')=''
    or strpos(lower(concat_ws(' ',book.title,book.author)),lower(p_query))>0)
   order by lower(book.title),book.id limit 21 offset greatest(0,least(p_page,10000))*20
  )
 )
 select jsonb_build_object(
  'records', coalesce((select jsonb_agg(record order by due_on,title_sort,id)
   from (select * from page order by due_on,title_sort,id limit 20) visible), '[]'::jsonb),
  'hasMore',(select count(*)>20 from page),
  'today',p_today
 )
 from access;
$$;

revoke all on function public.academyos_family_library(uuid,uuid,text,integer,text,text,integer,date)
 from public,anon,authenticated;
grant execute on function public.academyos_family_library(uuid,uuid,text,integer,text,text,integer,date)
 to service_role;

commit;
