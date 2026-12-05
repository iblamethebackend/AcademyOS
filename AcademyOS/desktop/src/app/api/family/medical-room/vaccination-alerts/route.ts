import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

async function vaccinationAlert(link:string,alert?:string) {
  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if(authError||!user?.email_confirmed_at||!email)
      return academicReply({error:'Sign in with a verified guardian account.'},401);

    const admin=adminSupabase();
    const scope={p_link:link,p_actor:user.id,p_email:email};
    const {data,error}=alert
      ?await admin.rpc('academyos_see_guardian_vaccination_alert',{...scope,p_alert:alert})
      :await admin.rpc('academyos_read_guardian_vaccination_alert',scope);
    if(error)throw error;
    if(!data)return academicReply({error:'This vaccination alert is unavailable.'},404);
    return academicReply(alert?{saved:true}:data);
  } catch(error) {
    return academicReply({error:familyStorageMissing(error)
      ?'Vaccination alerts are waiting for the school database update.'
      :'Vaccination alerts could not be reached. Try again shortly.'},503);
  }
}

export async function GET(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link');
  if(!uuid(link))return academicReply({error:'Choose a valid child account.'},400);
  return vaccinationAlert(link);
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {link,alert}=body??{};
  if(!uuid(link)||!uuid(alert))return academicReply({error:'Choose a valid vaccination alert.'},400);
  return vaccinationAlert(link,alert);
}
