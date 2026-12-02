begin;

create table public.academyos_student_identifiers (
 workspace_id uuid not null references public.academyos_workspaces(id) on delete cascade,
 student_id text not null check (length(student_id) between 1 and 64),
 kind text not null check (kind in ('board_roll','pen','apaar')),
 exam_session text not null default '',
 identifier text not null,
 revision uuid not null default gen_random_uuid(),
 unique (workspace_id,student_id,revision),
 check (exam_session=btrim(exam_session) and exam_session !~ '[[:cntrl:]]' and
  (case when kind='board_roll' then length(exam_session) between 1 and 64 else exam_session='' end)),
 check (identifier=btrim(identifier) and identifier !~ '[[:cntrl:]]' and case kind
  when 'pen' then identifier ~ '^[0-9]{1,32}$'
  when 'apaar' then identifier ~ '^[0-9]{12}$'
  else length(identifier) between 1 and 64 end)
);

create unique index academyos_student_identifier_slot
 on public.academyos_student_identifiers(workspace_id,student_id,kind,lower(exam_session));
create unique index academyos_student_national_identifier
 on public.academyos_student_identifiers(workspace_id,kind,identifier) where kind in ('pen','apaar');

alter table public.academyos_student_identifiers enable row level security;
revoke all on public.academyos_student_identifiers from public,anon,authenticated,service_role;

alter table public.academyos_student_register_events
 drop constraint academyos_student_register_events_action_check,
 add constraint academyos_student_register_events_action_check check (action in (
  'search','view','set_sr','link_sibling','unlink_sibling','read_identifiers','save_identifier','remove_identifier'
 )),
 add column identifier_kind text check (identifier_kind in ('board_roll','pen','apaar'));

create function public.academyos_require_student_identifier_scope(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text
) returns void language plpgsql set search_path=''
as $$
declare
 config jsonb:=public.academyos_student_register_scope(p_workspace,p_revision,p_actor,p_member);
begin
 if not exists(
  select 1 from public.academyos_student_register_roster(config,
   array(select public.academyos_approval_campuses(config,p_member)),array[p_student])
 ) then
  raise exception using errcode='42501',message='This student is unavailable at your assigned campuses.';
 end if;
end;
$$;

create function public.academyos_read_student_identifiers(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text
) returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 perform public.academyos_require_student_identifier_scope(p_workspace,p_revision,p_actor,p_member,p_student);
 insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids)
 values(p_workspace,p_actor,p_member,'read_identifiers',array[p_student]);
 return (
  select jsonb_build_object('records',coalesce(jsonb_agg(jsonb_build_object(
   'kind',i.kind,'session',i.exam_session,'value',i.identifier,'revision',i.revision
  ) order by case i.kind when 'board_roll' then 1 when 'pen' then 2 else 3 end,lower(i.exam_session)),'[]'))
  from public.academyos_student_identifiers i where i.workspace_id=p_workspace and i.student_id=p_student
 );
end;
$$;

create function public.academyos_write_student_identifier(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_student text,
 p_kind text,p_session text,p_identifier text,p_expected uuid
) returns void language plpgsql security definer set search_path=''
as $$
declare
 session_name text:=coalesce(btrim(p_session),'');
 current_record public.academyos_student_identifiers;
begin
 perform public.academyos_require_student_identifier_scope(p_workspace,p_revision,p_actor,p_member,p_student);
 if p_kind is null or p_kind not in ('board_roll','pen','apaar') or length(session_name)>64
  or session_name ~ '[[:cntrl:]]' or (p_kind='board_roll')<>(session_name<>'')
  or (p_identifier is null and p_expected is null)
  or (p_identifier is not null and (
   p_identifier<>btrim(p_identifier) or p_identifier ~ '[[:cntrl:]]' or case p_kind
    when 'pen' then p_identifier !~ '^[0-9]{1,32}$'
    when 'apaar' then p_identifier !~ '^[0-9]{12}$'
    else length(p_identifier) not between 1 and 64 end
  )) then
  raise exception using errcode='22023',message='Check the identifier and exam session.';
 end if;

 select * into current_record from public.academyos_student_identifiers i
 where i.workspace_id=p_workspace and i.student_id=p_student and i.kind=p_kind
  and lower(i.exam_session)=lower(session_name)
 for update;

 if current_record.identifier is not distinct from p_identifier
  and (current_record.revision is not null or p_expected is not null) then return; end if;
 if current_record.revision is distinct from p_expected then
  raise exception using errcode='40001',message='This identifier changed. Reload identifiers and try again.';
 end if;

 if p_identifier is null then
  delete from public.academyos_student_identifiers
   where workspace_id=p_workspace and student_id=p_student and revision=p_expected;
 elsif p_expected is not null then
  update public.academyos_student_identifiers set identifier=p_identifier,revision=gen_random_uuid()
   where workspace_id=p_workspace and student_id=p_student and revision=p_expected;
 else
  insert into public.academyos_student_identifiers(workspace_id,student_id,kind,exam_session,identifier)
  values(p_workspace,p_student,p_kind,session_name,p_identifier)
  on conflict (workspace_id,student_id,kind,lower(exam_session)) do nothing;
  if not found then
   raise exception using errcode='40001',message='An identifier for this type or session already exists. Reload identifiers.';
  end if;
 end if;

 insert into public.academyos_student_register_events(workspace_id,actor_id,member_id,action,student_ids,identifier_kind)
 values(p_workspace,p_actor,p_member,case when p_identifier is null then 'remove_identifier' else 'save_identifier' end,
  array[p_student],p_kind);
end;
$$;

revoke all on function public.academyos_require_student_identifier_scope(uuid,integer,uuid,text,text),
 public.academyos_read_student_identifiers(uuid,integer,uuid,text,text),
 public.academyos_write_student_identifier(uuid,integer,uuid,text,text,text,text,text,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.academyos_read_student_identifiers(uuid,integer,uuid,text,text),
 public.academyos_write_student_identifier(uuid,integer,uuid,text,text,text,text,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
