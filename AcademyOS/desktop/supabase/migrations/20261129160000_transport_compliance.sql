-- Read expiry reminders directly from the active Transport registers.
create function public.academyos_read_transport_compliance(
 p_workspace uuid,p_revision integer,p_member text,p_today date,p_campus text,p_status text,p_page integer
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 school jsonb;
 campuses jsonb;
 campus_ids text[];
begin
 select configuration into school from public.academyos_workspaces where id=p_workspace and revision=p_revision;
 if not found then raise exception using errcode='40001',message='School setup changed. Reload Transport.'; end if;
 if p_member is null or p_today is null or p_status is null or p_status not in ('all','expiring','overdue')
    or p_page is null or p_page not between 0 and 10000 then
  raise exception using errcode='22023',message='Choose a valid compliance view.';
 end if;

 select coalesce(jsonb_agg(jsonb_build_object('id',c->>'id','name',c->>'name') order by c->>'name',c->>'id'),'[]'),
  coalesce(array_agg(c->>'id'),array[]::text[]) into campuses,campus_ids
 from jsonb_array_elements(school->'campuses') c
 where c->>'inChargeId'=p_member or (c->'staffIds') ? p_member;
 if p_campus is not null and not (p_campus=any(campus_ids)) then
  raise exception using errcode='42501',message='Choose a campus assigned to you.';
 end if;

 return (
  with reminders as (
   select v.id,v.campus_id,v.registration as label,'vehicles' as register,doc.document,doc.expiry_on
   from public.academyos_transport_vehicles v
   cross join lateral (values
    ('fitnessUntil',v.fitness_until),('insuranceUntil',v.insurance_until),
    ('pollutionUntil',v.pollution_until),('permitUntil',v.permit_until)
   ) doc(document,expiry_on)
   where v.workspace_id=p_workspace and v.campus_id=any(campus_ids) and v.active and doc.expiry_on<=p_today+30
   union all
   select d.id,d.campus_id,d.name,'drivers','licenceUntil',d.licence_until
   from public.academyos_transport_drivers d
   where d.workspace_id=p_workspace and d.campus_id=any(campus_ids) and d.active and d.licence_until<=p_today+30
  ), totals as (
   select count(*) filter(where expiry_on<p_today) as overdue,
    count(*) filter(where expiry_on>=p_today) as expiring
   from reminders
  ), visible as (
   select *,row_number() over(order by expiry_on,register,id,document) as n from (
    select * from reminders
    where (p_campus is null or campus_id=p_campus)
     and (p_status='all' or (p_status='overdue' and expiry_on<p_today)
      or (p_status='expiring' and expiry_on>=p_today))
    order by expiry_on,register,id,document limit 21 offset p_page::bigint*20
   ) page
  )
  select jsonb_build_object('campuses',campuses,'overdue',totals.overdue,'expiring',totals.expiring,
   'hasMore',(select count(*)>20 from visible),
   'records',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'campusId',campus_id,'label',label,'register',register,
    'document',document,'expiresOn',expiry_on,'daysLeft',expiry_on-p_today
   ) order by n) filter(where n<=20),'[]') from visible))
  from totals
 );
end;
$$;

revoke execute on function public.academyos_read_transport_compliance(uuid,integer,text,date,text,text,integer)
 from public,anon,authenticated;
grant execute on function public.academyos_read_transport_compliance(uuid,integer,text,date,text,text,integer)
 to service_role;
