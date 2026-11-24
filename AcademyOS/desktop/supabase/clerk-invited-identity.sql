-- Resolve only a pending invited identity, or an identity already bound to this Clerk user.
-- The application verifies the Clerk session and email before using this service-only function.
begin;
create or replace function public.academyos_clerk_invited_identity(p_email text,p_clerk_id text)
returns uuid language sql stable security definer set search_path='' as $$
 select u.id
 from auth.users u
 where u.email=lower(p_email)
 and (
  u.raw_app_meta_data->>'academyos_clerk_user_id'=p_clerk_id
  or (u.invited_at is not null and u.email_confirmed_at is null
   and u.raw_app_meta_data->>'academyos_clerk_user_id' is null
   and exists (
    select 1 from public.academyos_invitations i
    where i.email=u.email and i.status='pending' and i.expires_at>now()
   )
  )
 )
 limit 1;
$$;
revoke all on function public.academyos_clerk_invited_identity(text,text) from public,anon,authenticated;
grant execute on function public.academyos_clerk_invited_identity(text,text) to service_role;
commit;
