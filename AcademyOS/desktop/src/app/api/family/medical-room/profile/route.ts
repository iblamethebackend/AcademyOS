
import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {healthProfileInput,type HealthProfileDetails} from '@/features/medical/lib/medical-health-profile';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link');
  if(!link||!workspaceIdPattern.test(link))return academicReply({error:'Choose a valid child account.'},400);
  return guardianProfile(link);
}

export async function PATCH(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {link,revision}=body??{};
  const profile=healthProfileInput(body);
  if(typeof link!=='string'||!workspaceIdPattern.test(link)||!Number.isInteger(revision)||revision<0||revision>=2147483647||!profile)
    return academicReply({error:'Check the health details. Each emergency contact needs a name, relationship and valid phone number.'},400);
  return guardianProfile(link,{profile,revision});
}

async function guardianProfile(link:string,update?:{profile:HealthProfileDetails;revision:number}) {
  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if(authError||!user?.email_confirmed_at||!email)
      return academicReply({error:'Sign in with a verified guardian account.'},401);
    const admin=adminSupabase();
    const identity={p_link:link,p_actor:user.id,p_email:email};
    const {data,error}=update?await admin.rpc('academyos_guardian_update_health_profile',{
      ...identity,p_expected:update.revision,p_allergies:update.profile.allergies,p_conditions:update.profile.conditions,
      p_medications:update.profile.medications,p_contacts:update.profile.contacts,
      ...(update.profile.bloodGroup!==undefined?{p_blood_group:update.profile.bloodGroup}:{}),
      ...(update.profile.familyDoctor!==undefined?{p_family_doctor:update.profile.familyDoctor}:{}),
    }):await admin.rpc('academyos_guardian_read_health_profile',identity);
    if(error)throw error;
    if(!data)return academicReply({error:'This health profile is unavailable.'},404);
    return academicReply(update?{saved:true}:data);
  } catch(error) {
    const {code}=(error??{}) as {code?:string};
    if(code==='40001')return academicReply({error:'This health profile has changed. Cancel editing to load the latest version.'},409);
    if(code==='22023')return academicReply({error:'Check the health details and emergency contacts.'},400);
    return academicReply({error:familyStorageMissing(error)
      ?'Health profiles are waiting for the school database update.'
      :'The health profile could not be reached. Try again shortly.'},503);
  }
}
