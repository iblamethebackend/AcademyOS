
import type {NextRequest} from 'next/server';
import {familyEmail} from '@/lib/family-portals';
import {medicalPage} from '@/lib/medical-room';
import {academicReply} from '@/lib/supabase/academic-timetable';
import {adminSupabase} from '@/lib/supabase/admin';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {serverSupabase} from '@/lib/supabase/server';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link')??'';
  const page=medicalPage(request.nextUrl.searchParams.get('page'));
  if(!workspaceIdPattern.test(link)||page===null)return academicReply({error:'Choose a valid visit history.'},400);

  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if(authError||!user?.email_confirmed_at||!email)
      return academicReply({error:'Sign in with a verified guardian account.'},401);
    const {data,error}=await adminSupabase().rpc('academyos_medical_guardian',{
      p_link:link,p_actor:user.id,p_email:email,p_page:page,
    });
    if(error)throw error;
    if(!data)return academicReply({error:'This visit history is unavailable.'},404);
    return academicReply(data);
  } catch(error) {
    return academicReply({error:familyStorageMissing(error)
      ? 'The Medical Room is waiting for the school database update.'
      : 'Visit history could not be reached. Try again shortly.'},503);
  }
}
