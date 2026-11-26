import type {NextRequest} from 'next/server';
import {reportRoles,type ReportView} from '@/lib/report-cards';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply} from '@/lib/supabase/academic-timetable';
import {readStaffReports,reportError,staffReports,writeStaffReport} from '@/lib/supabase/report-cards';

function reportView(view:unknown): view is ReportView {
  return typeof view==='string' && Object.hasOwn(reportRoles,view);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const view = params.get('view');
  if (!reportView(view)) return academicReply({error:'Choose a report cards view.'},400);
  try {
    const result = await staffReports(params.get('workspaceId') ?? '',view);
    return result.failure ?? await readStaffReports(request,result.scope);
  } catch (error) {
    return reportError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if (!reportView(body?.view) || typeof body.workspaceId!=='string')
    return academicReply({error:'Choose a report cards view.'},400);
  try {
    const result = await staffReports(body.workspaceId,body.view);
    return result.failure ?? await writeStaffReport(result.scope,body);
  } catch (error) {
    return reportError(error);
  }
}
