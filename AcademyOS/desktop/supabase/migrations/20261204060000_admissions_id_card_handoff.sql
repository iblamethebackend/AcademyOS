begin;

create function public.academyos_admissions_id_card(
 p_workspace uuid,p_revision integer,p_actor uuid,p_member text,p_admission uuid,p_request uuid,p_note text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 config jsonb:=public.academyos_school_calendar_staff_scope(p_workspace,p_revision,p_actor,p_member,false);
 staff_role text;
 student jsonb;
 campus jsonb;
 card public.academyos_certificates;
 active_elsewhere boolean;
begin
 select m->>'role' into staff_role from jsonb_array_elements(config->'members') m where m->>'id'=p_member;
 if staff_role is null or staff_role not in ('Admissions','Front office')
  or (p_request is not null and staff_role<>'Front office')
  or not exists(select 1 from public.academyos_invitations i
    join jsonb_array_elements(config->'members') m on m->>'id'=i.member_id and i.email=lower(m->>'email')
    where i.workspace_id=p_workspace and i.member_id=p_member and i.user_id=p_actor and i.status='accepted') then
  raise exception using errcode='42501',message='An active Front Office assignment is required to request a student ID card.';
 end if;

 if not exists(select 1 from public.academyos_admissions a
   where a.id=p_admission and a.workspace_id=p_workspace and a.stage='admitted') then
  return null;
 end if;

 campus:=public.academyos_certificate_campus(config,p_admission::text);
 if not exists(select 1 from public.academyos_approval_campuses(config,p_member) c(id) where c.id=campus->>'id') then
  if p_request is not null then
   raise exception using errcode='42501',message='You can request student ID cards for your assigned campuses.';
  end if;
  return jsonb_build_object('available',false);
 end if;

 select s into student from jsonb_array_elements(config->'students') s where s->>'id'=p_admission::text;
 if student is null or coalesce(btrim(student->>'admissionNo'),'')='' then return null; end if;

 if p_request is not null then
  if length(coalesce(p_note,''))>300 then
   raise exception using errcode='22023',message='Enter a note of up to 300 characters.';
  end if;
  if not exists(select 1 from public.academyos_certificates c
    where c.id=p_request and c.workspace_id=p_workspace and c.student_id=p_admission::text
     and c.campus_id=campus->>'id' and c.kind='id_card' and c.requested_by=p_actor and c.note=coalesce(p_note,'')) then
   if exists(select 1 from public.academyos_certificates c
     where c.workspace_id=p_workspace and c.student_id=p_admission::text and c.kind='id_card'
      and (c.status in ('requested','approved') or (c.status='issued' and c.campus_id=campus->>'id'))) then
    raise exception using errcode='23505',message='A student ID card request or issued card already exists.';
   end if;

   -- The existing RPC enforces idempotency and the unique open-request index handles concurrent submissions.
   perform public.academyos_update_certificate(p_workspace,p_revision,p_request,0,p_actor,'Front office',p_member,'request',
    jsonb_build_object('kind','id_card','studentId',p_admission::text,'note',coalesce(p_note,'')));
  end if;
 end if;

 select c.* into card from public.academyos_certificates c
  where c.workspace_id=p_workspace and c.student_id=p_admission::text and c.campus_id=campus->>'id' and c.kind='id_card'
  order by case when c.status in ('requested','approved') then 0 when c.status='issued' then 1 else 2 end,
   c.requested_at desc,c.id desc limit 1;

 select exists(select 1 from public.academyos_certificates c
   where c.workspace_id=p_workspace and c.student_id=p_admission::text and c.campus_id<>campus->>'id'
    and c.kind='id_card' and c.status in ('requested','approved')) into active_elsewhere;

 return jsonb_build_object(
  'available',true,'student',student->>'name','admissionNo',student->>'admissionNo','grade',student->>'grade','campus',campus->>'name',
  'canRequest',staff_role='Front office' and not active_elsewhere and
   (card.id is null or card.status in ('declined','cancelled')),
  'hasOtherCampusRequest',active_elsewhere,
  'card',case when card.id is not null then jsonb_build_object(
   'id',card.id,'status',card.status,'serial',card.serial,'issuedOn',card.issued_on
  ) end
 );
end;
$$;

revoke all on function public.academyos_admissions_id_card(uuid,integer,uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.academyos_admissions_id_card(uuid,integer,uuid,text,uuid,uuid,text) to service_role;

notify pgrst,'reload schema';
commit;
