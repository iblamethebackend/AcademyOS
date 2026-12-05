import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {validCalendarMonth} from '@/features/academics/lib/school-calendar';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {calendarContext,schoolCalendarError,schoolCalendarReply} from '@/features/academics/server/school-calendar';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const link=params.get('link'),month=params.get('month');
  if (!link||!workspaceIdPattern.test(link)||(month!==null&&!validCalendarMonth(month)))
    return academicReply({error:'Choose a valid student link and calendar month.'},400);
  try {
    const {data:{user},error:authError}=await (await serverSupabase()).auth.getUser();
    const email=familyEmail(user?.email);
    if (authError||!user?.email_confirmed_at||!email)
      return academicReply({error:'Sign in with a verified email to see the school calendar.'},401);
    const [access]=await readFamilyLinks(user,link);
    if (!access?.choice.student)
      return academicReply({error:'This student link is unavailable. Contact your school office.'},404);
    const context=calendarContext(access.state,month);
    const {data,error}=await adminSupabase().rpc('academyos_read_family_school_calendar',{
      p_link:link,p_user:user.id,p_email:email,p_revision:access.revision,p_month:context.month+'-01',
    });
    if (error) return schoolCalendarError(error);
    if (!data) return academicReply({error:'This student link changed. Reload the family portal.'},409);
    return schoolCalendarReply(data,context);
  } catch (error) {
    return schoolCalendarError(error);
  }
}
