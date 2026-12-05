import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {reportPage,type FamilyReports} from '@/features/exams/lib/report-cards';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {printReport,reportError} from '@/features/exams/server/report-cards';
import {serverSupabase} from '@/server/supabase/server';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const link = params.get('link') ?? '';
  const report = params.get('report');
  const page = reportPage(params);
  const printing = params.get('print')==='1';
  if (!workspaceIdPattern.test(link) || report!==null&&!workspaceIdPattern.test(report) || (printing&&!report) || page===null)
    return academicReply({error:'Choose a valid student or report.'},400);
  try {
    const {data:{user},error:authError} = await (await serverSupabase()).auth.getUser();
    const email = familyEmail(user?.email);
    if (authError || !user?.email_confirmed_at || !email)
      return academicReply({error:'Sign in with a verified account to see report cards.'},401);
    const [access] = await readFamilyLinks(user,link);
    if (!access?.choice.student) return academicReply({error:'This report is unavailable.'},404);
    const {data,error} = await adminSupabase().rpc('academyos_family_report_cards',{
      p_link:link,p_user:user.id,p_email:email,p_revision:access.revision,p_report:report,p_page:report?0:page,
    });
    if (error) throw error;
    if (!data) return academicReply({error:'This report is unavailable.'},404);
    const result = data as FamilyReports;
    const item = result.reports[0];
    if (report && !item?.card) return academicReply({error:'This report is unavailable.'},404);
    return printing && item?.card ? printReport(item,item.card) : academicReply(result);
  } catch (error) {
    return reportError(error);
  }
}
