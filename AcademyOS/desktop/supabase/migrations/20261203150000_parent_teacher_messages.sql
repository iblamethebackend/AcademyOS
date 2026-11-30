begin;

create table public.academyos_parent_teacher_threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
  class_id text not null,
  student_id text not null,
  teacher_member_id text not null,
  teacher_user_id uuid not null,
  guardian_link_id uuid not null,
  guardian_user_id uuid not null,
  last_sequence integer not null default 0,
  teacher_read_through integer not null default 0,
  guardian_read_through integer not null default 0,
  last_message_at timestamptz not null default now(),
  unique (workspace_id,class_id,student_id,teacher_member_id,teacher_user_id,guardian_link_id,guardian_user_id),
  check (teacher_read_through between 0 and last_sequence and guardian_read_through between 0 and last_sequence)
);

create table public.academyos_parent_teacher_messages (
  thread_id uuid not null references public.academyos_parent_teacher_threads(id) on delete cascade,
  sequence integer not null check (sequence>0),
  request_id uuid not null,
  sender text not null check (sender in ('teacher','guardian')),
  body text not null check (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]'),
  sent_at timestamptz not null default clock_timestamp(),
  primary key (thread_id,sequence),
  unique (thread_id,request_id)
);

create index academyos_parent_teacher_unread on public.academyos_parent_teacher_messages(thread_id,sender,sequence);
alter table public.academyos_parent_teacher_threads enable row level security;
alter table public.academyos_parent_teacher_messages enable row level security;
revoke all on public.academyos_parent_teacher_threads,public.academyos_parent_teacher_messages
  from public,anon,authenticated,service_role;

-- Resolve the active people before joining any stored conversations.
-- A different guardian, class or teacher account never inherits the thread.
create function public.academyos_parent_teacher_contacts(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_link uuid,p_email text,
  p_class text,p_contact uuid
) returns table (
  workspace_id uuid,class_id text,class_name text,student_id text,student_name text,
  teacher_member_id text,teacher_user_id uuid,guardian_link_id uuid,guardian_user_id uuid,participant text
) language plpgsql set search_path='' as $$
declare
  config jsonb;
  school_id uuid;
  linked_student text;
begin
  if p_link is null then
    school_id:=p_workspace;
    config:=public.academyos_ptm_teacher_scope(p_workspace,p_revision,p_actor,p_member);
  else
    select * into school_id,config,linked_student from public.academyos_ptm_family_scope(p_link,p_actor,p_email,p_revision);
  end if;

  return query
  with classes as materialized (
    select cls from jsonb_array_elements(coalesce(config->'classes','[]')) cls
    where config#>'{brand,parentPortal}'='true'::jsonb
      and (p_class is null or cls->>'id'=p_class)
      and (p_link is not null or cls->>'classTeacherId'=p_member)
      and (p_link is null or (cls->'studentIds') ? linked_student)
  )
  select school_id,cls->>'id',btrim(concat_ws(' ',cls->>'grade',cls->>'section')),
    link.student_id,child->>'name',teacher->>'id',account.user_id,link.id,link.user_id,
    case when p_link is null then link.email else teacher->>'name' end
  from classes
  join jsonb_array_elements(coalesce(config->'members','[]')) teacher
    on teacher->>'id'=cls->>'classTeacherId' and teacher->>'status'='Active'
  join public.academyos_family_links link on link.workspace_id=school_id
    and link.role='guardian' and link.accepted_at is not null and link.revoked_at is null and link.user_id is not null
    and (p_link is null or link.id=p_link)
    and (p_contact is null or link.id=p_contact) and (cls->'studentIds') ? link.student_id
  join auth.users guardian on guardian.id=link.user_id and lower(guardian.email)=link.email
    and guardian.email_confirmed_at is not null
  join jsonb_array_elements(coalesce(config->'students','[]')) child on child->>'id'=link.student_id
  cross join lateral (
    select candidate.user_id
    from (
      select p_actor as user_id,0 as priority where p_link is null
      union all
      select i.user_id,1 from public.academyos_invitations i
      where p_link is not null and i.workspace_id=school_id and i.member_id=teacher->>'id'
        and i.email=lower(teacher->>'email') and i.status='accepted' and i.user_id is not null
      union all
      select w.owner_id,2 from public.academyos_workspaces w where p_link is not null and w.id=school_id
    ) candidate
    where public.academyos_ptm_active_teacher(school_id,config,teacher->>'id',candidate.user_id)
    order by candidate.priority,candidate.user_id limit 1
  ) account;
end;
$$;

create function public.academyos_read_parent_teacher_inbox(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_link uuid,p_email text,
  p_class text,p_page integer,p_search text,p_summary boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare opposite text:=case when p_link is null then 'guardian' else 'teacher' end;
begin
  if p_page is null or p_page not between 0 and 10000 or char_length(coalesce(p_search,''))>100 then
    raise exception using errcode='22023',message='Check the message search and page.';
  end if;
  return (
    with inbox as materialized (
      select c.class_id,c.class_name,c.student_id,c.student_name,c.guardian_link_id,c.participant,
        t.id,t.last_message_at,(select count(*) from public.academyos_parent_teacher_messages m
          where m.thread_id=t.id and m.sender=opposite and m.sequence>
            case when p_link is null then t.teacher_read_through else t.guardian_read_through end
        ) as unread
      from public.academyos_parent_teacher_contacts(
        p_workspace,p_revision,p_actor,p_member,p_link,p_email,p_class,null
      ) c left join public.academyos_parent_teacher_threads t
        using (workspace_id,class_id,student_id,teacher_member_id,teacher_user_id,guardian_link_id,guardian_user_id)
    ), page as (
      select * from inbox
      where not p_summary and (coalesce(p_search,'')='' or
        strpos(lower(concat_ws(' ',student_name,class_name,participant)),lower(p_search))>0)
      order by (unread>0) desc,last_message_at desc nulls last,student_name,class_id,guardian_link_id
      limit 21 offset p_page*20
    )
    select jsonb_build_object('unread',coalesce((select sum(unread) from inbox),0),
      'hasMore',(select count(*)>20 from page),
      'contacts',coalesce((select jsonb_agg(jsonb_build_object(
        'classId',c.class_id,'className',c.class_name,'studentName',c.student_name,'linkId',c.guardian_link_id,
        'participant',c.participant,'hasThread',c.id is not null,'lastMessageAt',c.last_message_at,'unread',c.unread
      ) order by (unread>0) desc,last_message_at desc nulls last,student_name,class_id,guardian_link_id)
      from (select * from page order by (unread>0) desc,last_message_at desc nulls last,student_name,class_id,guardian_link_id limit 20) c),'[]'))
  );
end;
$$;

create function public.academyos_read_parent_teacher_thread(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_link uuid,p_email text,
  p_class text,p_contact uuid,p_before integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  target record;
  thread public.academyos_parent_teacher_threads;
  own_side text:=case when p_link is null then 'teacher' else 'guardian' end;
  opposite text:=case when p_link is null then 'guardian' else 'teacher' end;
begin
  if p_class is null or p_contact is null or (p_before is not null and p_before<1) then
    raise exception using errcode='22023',message='Choose a conversation.';
  end if;
  select * into target from public.academyos_parent_teacher_contacts(
    p_workspace,p_revision,p_actor,p_member,p_link,p_email,p_class,p_contact
  );
  if not found then raise exception using errcode='42501',message='This conversation is unavailable.'; end if;
  select t.* into thread from public.academyos_parent_teacher_threads t
  where (t.workspace_id,t.class_id,t.student_id,t.teacher_member_id,t.teacher_user_id,t.guardian_link_id,t.guardian_user_id)=
    (target.workspace_id,target.class_id,target.student_id,target.teacher_member_id,target.teacher_user_id,target.guardian_link_id,target.guardian_user_id);
  return (
    with page as (
      select * from public.academyos_parent_teacher_messages
      where thread_id=thread.id and sequence<=thread.last_sequence and (p_before is null or sequence<p_before)
      order by sequence desc limit 31
    )
    select jsonb_build_object('hasOlder',(select count(*)>30 from page),
      'readThrough',coalesce(case when own_side='teacher' then thread.teacher_read_through else thread.guardian_read_through end,0),
      'latestIncoming',coalesce((select max(m.sequence) from public.academyos_parent_teacher_messages m
        where m.thread_id=thread.id and m.sequence<=thread.last_sequence and m.sender=opposite),0),
      'messages',coalesce((select jsonb_agg(jsonb_build_object(
        'sequence',sequence,'mine',sender=own_side,'text',body,'sentAt',sent_at
      ) order by sequence) from (select * from page order by sequence desc limit 30) messages),'[]'))
  );
end;
$$;

create function public.academyos_change_parent_teacher_thread(
  p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_link uuid,p_email text,
  p_class text,p_contact uuid,p_action text,p_request uuid,p_body text,p_through integer
) returns void language plpgsql security definer set search_path='' as $$
declare
  target record;
  teacher_config jsonb;
  thread public.academyos_parent_teacher_threads;
  existing public.academyos_parent_teacher_messages;
  own_side text:=case when p_link is null then 'teacher' else 'guardian' end;
  clean_body text:=btrim(p_body,E' \n\r\t');
begin
  if p_contact is null or p_class is null or p_action is null or p_action not in ('send','read')
    or (p_action='send' and (p_request is null or clean_body is null or char_length(clean_body) not between 1 and 2000
      or clean_body !~ '[^[:space:]]'))
    or (p_action='read' and (p_through is null or p_through<1)) then
    raise exception using errcode='22023',message='Check your message and try again.';
  end if;
  select * into target from public.academyos_parent_teacher_contacts(
    p_workspace,p_revision,p_actor,p_member,p_link,p_email,p_class,p_contact
  );
  if not found then raise exception using errcode='42501',message='This conversation is unavailable.'; end if;

  perform 1 from public.academyos_family_links l where l.id=target.guardian_link_id
    and l.user_id=target.guardian_user_id and l.accepted_at is not null and l.revoked_at is null for share;
  if not found then raise exception using errcode='42501',message='This conversation is unavailable.'; end if;
  perform 1 from public.academyos_invitations i where i.workspace_id=target.workspace_id
    and i.member_id=target.teacher_member_id and i.user_id=target.teacher_user_id and i.status='accepted' for share;
  select w.configuration into teacher_config from public.academyos_workspaces w where w.id=target.workspace_id;
  if not public.academyos_ptm_active_teacher(target.workspace_id,teacher_config,target.teacher_member_id,target.teacher_user_id) then
    raise exception using errcode='42501',message='This conversation is unavailable.';
  end if;

  if p_action='send' then
    insert into public.academyos_parent_teacher_threads
      (workspace_id,class_id,student_id,teacher_member_id,teacher_user_id,guardian_link_id,guardian_user_id)
    values (target.workspace_id,target.class_id,target.student_id,target.teacher_member_id,target.teacher_user_id,
      target.guardian_link_id,target.guardian_user_id)
    on conflict (workspace_id,class_id,student_id,teacher_member_id,teacher_user_id,guardian_link_id,guardian_user_id) do nothing;
  end if;
  select t.* into thread from public.academyos_parent_teacher_threads t
  where (t.workspace_id,t.class_id,t.student_id,t.teacher_member_id,t.teacher_user_id,t.guardian_link_id,t.guardian_user_id)=
    (target.workspace_id,target.class_id,target.student_id,target.teacher_member_id,target.teacher_user_id,target.guardian_link_id,target.guardian_user_id)
  for update;
  if not found then return; end if;

  if p_action='read' then
    -- Advance to the thread snapshot the recipient opened, without clearing later arrivals.
    update public.academyos_parent_teacher_threads set
      teacher_read_through=case when own_side='teacher' then greatest(teacher_read_through,least(p_through,last_sequence)) else teacher_read_through end,
      guardian_read_through=case when own_side='guardian' then greatest(guardian_read_through,least(p_through,last_sequence)) else guardian_read_through end
    where id=thread.id;
    return;
  end if;

  select * into existing from public.academyos_parent_teacher_messages where thread_id=thread.id and request_id=p_request;
  if found then
    if existing.sender<>own_side or existing.body<>clean_body then
      raise exception using errcode='40001',message='Start a new message and try again.';
    end if;
    return;
  end if;
  insert into public.academyos_parent_teacher_messages(thread_id,sequence,request_id,sender,body)
    values(thread.id,thread.last_sequence+1,p_request,own_side,clean_body)
    returning * into existing;
  update public.academyos_parent_teacher_threads set last_sequence=existing.sequence,last_message_at=existing.sent_at
  where id=thread.id;
end;
$$;

revoke all on function
  public.academyos_parent_teacher_contacts(uuid,integer,uuid,text,uuid,text,text,uuid),
  public.academyos_read_parent_teacher_inbox(uuid,integer,uuid,text,uuid,text,text,integer,text,boolean),
  public.academyos_read_parent_teacher_thread(uuid,integer,uuid,text,uuid,text,text,uuid,integer),
  public.academyos_change_parent_teacher_thread(uuid,integer,uuid,text,uuid,text,text,uuid,text,uuid,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function
  public.academyos_read_parent_teacher_inbox(uuid,integer,uuid,text,uuid,text,text,integer,text,boolean),
  public.academyos_read_parent_teacher_thread(uuid,integer,uuid,text,uuid,text,text,uuid,integer),
  public.academyos_change_parent_teacher_thread(uuid,integer,uuid,text,uuid,text,text,uuid,text,uuid,text,integer)
  to service_role;

notify pgrst,'reload schema';
commit;
