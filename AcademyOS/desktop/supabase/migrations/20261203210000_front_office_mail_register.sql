begin;

create table public.academyos_front_office_mail (
 id uuid primary key,
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 campus_id text not null check (length(campus_id) between 1 and 64),
 direction text not null check (direction in ('inward','dispatch')),
 reference text not null check (length(btrim(reference)) between 1 and 100 and reference !~ '[[:cntrl:]]'),
 correspondent text not null check (length(btrim(correspondent)) between 1 and 120 and correspondent !~ '[[:cntrl:]]'),
 subject text not null check (length(btrim(subject)) between 1 and 200 and subject !~ '[[:cntrl:]]'),
 mail_date date not null check (mail_date between date '1900-01-01' and date '2100-12-31'),
 follow_up_due_on date check (follow_up_due_on between mail_date and date '2100-12-31'),
 follow_up_note text check (length(btrim(follow_up_note)) between 1 and 400
  and translate(follow_up_note,E'\t\n\r','') !~ '[[:cntrl:]]'),
 completed_at timestamptz,
 completed_by uuid,
 revision integer not null default 1 check (revision>0),
 created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp(),
 check ((completed_at is null)=(completed_by is null)),
 check (follow_up_due_on is not null or (follow_up_note is null and completed_at is null))
);

create index academyos_mail_register_campus
 on public.academyos_front_office_mail(workspace_id,campus_id,mail_date desc,created_at desc,id desc);
create index academyos_mail_pending_campus
 on public.academyos_front_office_mail(workspace_id,campus_id,follow_up_due_on)
 where follow_up_due_on is not null and completed_at is null;
alter table public.academyos_front_office_mail enable row level security;
revoke all on public.academyos_front_office_mail from public,anon,authenticated,service_role;

create function public.academyos_read_front_office_mail(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,
 p_direction text,p_follow_up text,p_query text,p_page integer
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 today date:=public.academyos_ptm_local_now(config)::date;
 term text:=lower(btrim(p_query));
 chosen text;
begin
 if p_direction is null or p_direction not in ('all','inward','dispatch')
  or p_follow_up is null or p_follow_up not in ('all','pending','overdue','completed')
  or term is null or length(term)>100 or term ~ '[[:cntrl:]]'
  or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid register filter and page.';
 end if;
 select id into chosen from public.academyos_visitor_campuses(config,p_member)
 where p_campus is null or id=p_campus order by lower(name),id limit 1;
 if p_campus is not null and chosen is null then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;

 return (
  with entries as materialized (
   select m.id,m.direction,m.reference,m.correspondent,m.subject,m.mail_date as date,m.revision,
    m.follow_up_due_on as "followUpDueOn",m.follow_up_note as "followUpNote",
    m.completed_at as "completedAt",m.created_at,
    case when p_follow_up in ('pending','overdue') then m.follow_up_due_on end as due_order
   from public.academyos_front_office_mail m
   where m.workspace_id=p_workspace and m.campus_id=chosen
    and (p_direction='all' or m.direction=p_direction)
    and (term='' or strpos(lower(m.reference),term)>0 or strpos(lower(m.correspondent),term)>0 or strpos(lower(m.subject),term)>0)
    and case p_follow_up
      when 'pending' then m.follow_up_due_on is not null and m.completed_at is null
      when 'overdue' then m.follow_up_due_on<today and m.completed_at is null
      when 'completed' then m.completed_at is not null
      else true end
   order by due_order,m.mail_date desc,m.created_at desc,m.id desc limit 21 offset p_page*20
  ), counts as (
   select count(*) as pending,count(*) filter (where m.follow_up_due_on<today) as overdue
   from public.academyos_front_office_mail m
   where m.workspace_id=p_workspace and m.campus_id=chosen
    and m.follow_up_due_on is not null and m.completed_at is null
  )
  select jsonb_build_object(
   'campusId',chosen,'today',today,
   'campuses',coalesce((select jsonb_agg(to_jsonb(c) order by lower(c.name),c.id)
    from public.academyos_visitor_campuses(config,p_member) c),'[]'),
   'pendingCount',counts.pending,'overdueCount',counts.overdue,
   'hasMore',(select count(*)>20 from entries),
   'records',coalesce((select jsonb_agg(to_jsonb(e)-'due_order'-'created_at'
     order by due_order,date desc,created_at desc,id desc)
    from (select * from entries order by due_order,date desc,created_at desc,id desc limit 20) e),'[]')
  ) from counts
 );
end;
$$;

create function public.academyos_change_front_office_mail(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_campus text,p_id uuid,
 p_action text,p_expected integer,p_values jsonb
) returns void language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_pickup_office_scope(p_workspace,p_revision,p_actor,p_member);
 today date:=public.academyos_ptm_local_now(config)::date;
 saved public.academyos_front_office_mail;
 direction_value text:=p_values->>'direction';
 reference_value text:=btrim(p_values->>'reference',E' \t\n\r');
 correspondent_value text:=btrim(p_values->>'correspondent',E' \t\n\r');
 subject_value text:=btrim(p_values->>'subject',E' \t\n\r');
 mail_date_value date;
 due_value date;
 note_value text:=nullif(btrim(p_values->>'followUpNote',E' \t\n\r'),'');
begin
 if p_id is null or p_action is null or p_action not in ('add','schedule','complete')
  or p_expected is null or p_expected not between 0 and 2147483646 or (p_action='add')<>(p_expected=0) then
  raise exception using errcode='22023',message='Choose a valid correspondence action.';
 end if;
 if not exists(select 1 from public.academyos_visitor_campuses(config,p_member) c where c.id=p_campus) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;
 if p_action in ('add','schedule') then
  due_value:=(p_values->>'followUpDueOn')::date;
  if (due_value is null and (p_action='schedule' or note_value is not null))
   or due_value>date '2100-12-31'
   or length(note_value)>400 or translate(note_value,E'\t\n\r','') ~ '[[:cntrl:]]' then
   raise exception using errcode='22023',message='Choose a follow-up date and keep the note within 400 characters.';
  end if;
 end if;

 if p_action='add' then
  mail_date_value:=(p_values->>'date')::date;
  if direction_value is null or direction_value not in ('inward','dispatch')
   or reference_value is null or length(reference_value) not between 1 and 100 or reference_value ~ '[[:cntrl:]]'
   or correspondent_value is null or length(correspondent_value) not between 1 and 120 or correspondent_value ~ '[[:cntrl:]]'
   or subject_value is null or length(subject_value) not between 1 and 200 or subject_value ~ '[[:cntrl:]]'
   or mail_date_value is null or mail_date_value not between date '1900-01-01' and least(today,date '2100-12-31')
   or due_value<mail_date_value then
   raise exception using errcode='22023',message='Enter a reference, sender or recipient, subject and a received or sent date on or before today.';
  end if;
  insert into public.academyos_front_office_mail(
   id,workspace_id,campus_id,direction,reference,correspondent,subject,mail_date,follow_up_due_on,follow_up_note,created_by,updated_by
  ) values(
   p_id,p_workspace,p_campus,direction_value,reference_value,correspondent_value,subject_value,mail_date_value,due_value,note_value,p_actor,p_actor
  ) on conflict (id) do nothing;
  if found then return; end if;
  select * into saved from public.academyos_front_office_mail m
   where m.id=p_id and m.workspace_id=p_workspace and m.campus_id=p_campus;
  if found and (saved.created_by,saved.direction,saved.reference,saved.correspondent,saved.subject,
    saved.mail_date,saved.follow_up_due_on,saved.follow_up_note)
    is not distinct from (p_actor,direction_value,reference_value,correspondent_value,subject_value,mail_date_value,due_value,note_value)
   then return; end if;
  raise exception using errcode='40001',message='This entry changed. Reopen the form and try again.';
 end if;

 select * into saved from public.academyos_front_office_mail m
 where m.id=p_id and m.workspace_id=p_workspace and m.campus_id=p_campus for update;
 if not found then
  raise exception using errcode='42501',message='This correspondence is outside your campus assignment.';
 end if;
 if p_action='schedule' and saved.completed_at is null
  and (saved.follow_up_due_on,saved.follow_up_note) is not distinct from (due_value,note_value) then return; end if;
 if p_action='complete' and saved.completed_by=p_actor and saved.revision=p_expected+1 then return; end if;
 if saved.revision<>p_expected then
  raise exception using errcode='40001',message='The follow-up changed. Refresh the register before updating it.';
 end if;

 if p_action='schedule' then
  if due_value<saved.mail_date then
   raise exception using errcode='22023',message='The follow-up date must be on or after the mail date.';
  end if;
  update public.academyos_front_office_mail set follow_up_due_on=due_value,follow_up_note=note_value,
   completed_at=null,completed_by=null,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
   where id=p_id;
 else
  if saved.follow_up_due_on is null or saved.completed_at is not null then
   raise exception using errcode='22023',message='Choose a pending follow-up to complete.';
  end if;
  update public.academyos_front_office_mail set completed_at=clock_timestamp(),
   completed_by=p_actor,revision=revision+1,updated_by=p_actor,updated_at=clock_timestamp()
   where id=p_id;
 end if;
end;
$$;

revoke all on function public.academyos_read_front_office_mail(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_change_front_office_mail(uuid,integer,uuid,text,text,uuid,text,integer,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_front_office_mail(uuid,integer,uuid,text,text,text,text,text,integer),
 public.academyos_change_front_office_mail(uuid,integer,uuid,text,text,uuid,text,integer,jsonb)
 to service_role;

notify pgrst,'reload schema';
commit;
