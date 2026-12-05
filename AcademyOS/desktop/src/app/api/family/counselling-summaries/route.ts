import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {medicalPage} from '@/features/medical/lib/medical-room';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {counsellingError} from '@/features/counselling/server/counselling';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const link = params.get('link');
  const id = params.get('id');
  const page = medicalPage(params.get('page'));
  if (!link || !workspaceIdPattern.test(link) || page===null || (id!==null && (!workspaceIdPattern.test(id) || page!==0))) {
    return academicReply({error:'Choose a valid parent summary view.'},400);
  }
  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    const email = familyEmail(user?.email);
    if (authError || !user?.email_confirmed_at || !email)
      return academicReply({error:'Sign in with your verified parent account.'},401);

    const {data,error} = await adminSupabase().rpc('academyos_read_guardian_parent_summaries',{
      p_link:link,p_actor:user.id,p_email:email,p_id:id,p_page:page,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}
