-- Apply after supabase/invitations.sql. Install this function before deploying the invitation form.
begin;

create or replace function public.academyos_prepare_teaching_invitation(
 p_owner uuid, p_workspace uuid, p_revision integer, p_member jsonb,
 p_departments jsonb, p_campuses jsonb, p_classes jsonb
)
returns public.academyos_invitations
language plpgsql
security invoker
set search_path = ''
as $$
declare
 invitation public.academyos_invitations;
begin
 if p_member->>'role' is distinct from 'Teacher'
    or jsonb_typeof(p_campuses) is distinct from 'array'
    or jsonb_typeof(p_classes) is distinct from 'array' then
  raise exception 'A teacher and valid campus and class assignments are required.';
 end if;

 -- This takes the owner-scoped workspace lock, checks the revision, and saves the invitation.
 invitation := public.academyos_prepare_invitation(p_owner, p_workspace, p_revision, p_member, p_departments);
 if invitation.member_id is distinct from (p_member->>'id') then
  raise exception 'The team roster changed. Reload before inviting.';
 end if;

 -- Keep the invitation and its class assignments in the same transaction and revision.
 update public.academyos_workspaces
 set configuration = jsonb_set(jsonb_set(configuration, '{campuses}', p_campuses), '{classes}', p_classes)
 where id = p_workspace and owner_id = p_owner;

 return invitation;
end;
$$;

revoke all on function public.academyos_prepare_teaching_invitation(uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb)
 from public, anon, authenticated;
grant execute on function public.academyos_prepare_teaching_invitation(uuid,uuid,integer,jsonb,jsonb,jsonb,jsonb)
 to service_role;

commit;
