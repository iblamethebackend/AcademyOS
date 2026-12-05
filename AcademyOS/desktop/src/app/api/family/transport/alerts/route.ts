import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const unavailable=()=>academicReply({error:'These ride alerts are unavailable.'},404);

async function guardianAccess(link:string) {
  const {data:{user},error}=await (await serverSupabase()).auth.getUser();
  const email=familyEmail(user?.email);
  if(error||!user?.email_confirmed_at||!email)
    return {failure:academicReply({error:'Sign in with a verified school account to see ride alerts.'},401)};
  const [access]=await readFamilyLinks(user,link);
  if(!access?.choice.student||access.choice.role!=='guardian') return {failure:unavailable()};
  return {scope:{p_link:link,p_user:user.id,p_email:email,p_revision:access.revision},timezone:academicTimezone(access.state)};
}

function deliveryError(error:unknown) {
  return academicReply({error:familyStorageMissing(error)
    ?'Ride alerts are waiting for the school database update.'
    :'Ride alerts could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const link=params.get('link');
  const page=Number(params.get('page')??0);
  if(!uuid(link)||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid ride alert page.'},400);
  try {
    const access=await guardianAccess(link);
    if(access.failure) return access.failure;
    const {data,error}=await adminSupabase().rpc('academyos_read_transport_alerts',{...access.scope,p_page:page});
    if(error) throw error;
    return data?academicReply({...data,timezone:access.timezone}):unavailable();
  } catch(error) {return deliveryError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {link,id,revision}=body??{};
  if(!uuid(link)||!uuid(id)||!Number.isInteger(revision)||revision<1||revision>2147483647)
    return academicReply({error:'Choose a valid ride alert.'},400);
  try {
    const access=await guardianAccess(link);
    if(access.failure) return access.failure;
    const {data,error}=await adminSupabase().rpc('academyos_see_transport_alert',{
      ...access.scope,p_alert:id,p_alert_revision:revision,
    });
    if(error) throw error;
    return data?academicReply({saved:true}):academicReply({error:'This alert changed or is no longer available. Reload the ride alerts.'},409);
  } catch(error) {return deliveryError(error)}
}
