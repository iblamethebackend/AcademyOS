import type {NextRequest} from 'next/server';
import {consentDownloadLogExportCsv, consentDownloadLogExportCsvFilename} from '@/features/medical/lib/medical-camps';
import {isSameOrigin} from '@/server/http/request-origin';
import {medicalPage, medicalRecordKey} from '@/features/medical/lib/medical-room';
import {academicScope} from '@/server/tenancy/academic-scope';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

async function logExportHistoryResponse(request: NextRequest) {
  const csv = request.method === 'POST';
  if (csv && !isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const campus = params.get('campus');
  const camp = params.get('camp');
  const page = csv ? null : medicalPage(params.get('page'));
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || !camp || !workspaceIdPattern.test(camp) ||
      !medicalRecordKey(campus) || (!csv && page === null)) {
    return academicReply({error:'Choose a valid camp and download log export page.'},400);
  }

  const from = params.get('from');
  const through = params.get('through');
  const exporter = params.get('exporter');
  if ([from,through].some(day=>day !== null && (!validTaskDate(day) || day < '0001-01-01')) ||
      (from && through && from > through) || (exporter !== null && !workspaceIdPattern.test(exporter))) {
    return academicReply({error:'Choose a valid export date range and exporter.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'medical');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_medical_camp_download_log_exports',{
      p_workspace:workspaceId, p_revision:scope.revision, p_actor:scope.userId, p_member:scope.memberId,
      p_campus:campus, p_camp:camp, p_page:page, p_from:from, p_through:through, p_exporter:exporter,
      ...(csv ? {p_csv:true} : {}),
    });
    if (error?.code === '42501') return academicReply({error:'This camp is outside your assigned access.'},403);
    if (error?.code === '40001') return academicReply({error:error.message},409);
    if (error) throw error;
    if (csv) {
      if (!Array.isArray(data)) throw new Error('Download log export history CSV unavailable');
      return new Response(consentDownloadLogExportCsv(data),{headers:{
        'Content-Type':'text/csv; charset=utf-8',
        'Content-Disposition':'attachment; filename="'+consentDownloadLogExportCsvFilename(camp)+'"',
        'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff',
      }});
    }
    return academicReply(data);
  } catch {
    return academicReply({error:csv ? 'The log export history CSV could not be downloaded. Try again shortly.' :
      'Download log export history could not be loaded. Try again shortly.'},503);
  }
}

export {logExportHistoryResponse as GET, logExportHistoryResponse as POST};
