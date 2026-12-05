import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const {searchParams} = request.nextUrl;
  const link = searchParams.get('link') ?? '';
  const view = searchParams.get('view') ?? 'loans';
  const page = Number(searchParams.get('page') ?? '0');
  const query = (searchParams.get('q') ?? '').trim();
  if (!workspaceIdPattern.test(link) || (view!=='loans' && view!=='catalogue') ||
      !Number.isInteger(page) || page<0 || page>10000 || query.length>100 || query.includes('\0')) {
    return academicReply({error:'Choose a valid library page.'},400);
  }

  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    const email = familyEmail(user?.email);
    if (authError || !user?.email_confirmed_at || !email) {
      return academicReply({error:'Sign in with a verified school account to open the library.'},401);
    }

    const [access] = await readFamilyLinks(user,link);
    if (!access?.choice.student || (view==='catalogue' && access.choice.role!=='student')) {
      return academicReply({error:'This library view is unavailable.'},404);
    }

    const {data,error} = await adminSupabase().rpc('academyos_family_library',{
      p_link:link,p_user:user.id,p_email:email,p_revision:access.revision,p_view:view,
      p_query:query,p_page:page,p_today:academicToday(access.state),
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This library view is unavailable.'},404);
    return academicReply(data);
  } catch (error) {
    return academicReply({error:familyStorageMissing(error)
      ? 'Family Library is waiting for the school database update.'
      : 'The library could not be reached. Try again shortly.'},503);
  }
}
