import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link')??'';
  if (!workspaceIdPattern.test(link)) return academicReply({error:'Choose a valid child account.'},400);

  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if (authError || !user?.email_confirmed_at || !email)
      return academicReply({error:'Sign in with a verified guardian account to see boarding details.'},401);

    const [access]=await readFamilyLinks(user,link);
    if (!access?.choice.student || access.choice.role!=='guardian')
      return academicReply({error:'This boarding view is unavailable.'},404);

    const timezone=academicTimezone(access.state);
    const {data,error}=await adminSupabase().rpc('academyos_family_hostel_boarding',{
      p_link:link,p_user:user.id,p_email:email,p_revision:access.revision,p_timezone:timezone,
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This boarding view is unavailable.'},404);
    return academicReply({...data,timezone});
  } catch (caught) {
    return academicReply({error:familyStorageMissing(caught)
      ?'Boarding details are waiting for the school database update.'
      :'Boarding details could not be reached. Try again shortly.'},503);
  }
}
