import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/lib/academic-timetable';
import {familyEmail} from '@/lib/family-portals';
import {feePage} from '@/lib/fees';
import {academicReply} from '@/lib/supabase/academic-timetable';
import {adminSupabase} from '@/lib/supabase/admin';
import {readFamilyLinks} from '@/lib/supabase/family-access';
import {feeError} from '@/lib/supabase/fee-response';
import {serverSupabase} from '@/lib/supabase/server';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const link = params.get('link') ?? '';
  const page = feePage(params);
  if (!workspaceIdPattern.test(link) || page===null) return academicReply({error:'Choose a valid guardian link.'},400);
  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    if (authError || !user?.email_confirmed_at || !familyEmail(user.email))
      return academicReply({error:'Sign in with a verified email to see fees.'},401);
    const [access] = await readFamilyLinks(user,link);
    if (!access?.choice.student || access.link.role!=='guardian')
      return academicReply({error:'This fee statement is unavailable for your account.'},404);
    const {data,error} = await adminSupabase().rpc('academyos_guardian_fees',{
      p_link:link,p_user:user.id,p_email:familyEmail(user.email),p_revision:access.revision,
      p_today:academicToday(access.state),p_zone:academicTimezone(access.state),p_page:page,
    });
    if (error) throw error;
    return data ? academicReply(data) : academicReply({error:'This fee statement is unavailable for your account.'},404);
  } catch (error) {
    return feeError(error);
  }
}
