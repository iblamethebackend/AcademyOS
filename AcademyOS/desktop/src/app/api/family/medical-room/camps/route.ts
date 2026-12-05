import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {medicalPage} from '@/features/medical/lib/medical-room';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const link=params.get('link')??'',page=medicalPage(params.get('page')),camp=params.get('camp');
  if(!workspaceIdPattern.test(link)||page===null||(camp!==null&&(!workspaceIdPattern.test(camp)||page!==0)))
    return academicReply({error:'Choose a valid camp history page.'},400);

  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if(authError||!user?.email_confirmed_at||!email)
      return academicReply({error:'Sign in with a verified guardian account.'},401);

    const {data,error}=await adminSupabase().rpc('academyos_guardian_medical_camp_history',{
      p_link:link,p_actor:user.id,p_email:email,p_page:page,...(camp?{p_camp:camp}:{}),
    });
    if(error)throw error;
    if(!data)return academicReply({error:'This camp history is unavailable.'},404);
    return academicReply(data);
  } catch(error) {
    return academicReply({error:familyStorageMissing(error)
      ?'Camp history is waiting for the school database update.'
      :'Camp history could not be reached. Try again shortly.'},503);
  }
}
