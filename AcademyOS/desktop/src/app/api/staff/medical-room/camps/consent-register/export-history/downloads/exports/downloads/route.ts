import type {NextRequest} from 'next/server';
import {medicalPage, medicalRecordKey} from '@/lib/medical-room';
import {academicReply, academicScope} from '@/lib/supabase/academic-timetable';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const campus = params.get('campus');
  const camp = params.get('camp');
  const page = medicalPage(params.get('page'));
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || !camp || !workspaceIdPattern.test(camp) ||
      !medicalRecordKey(campus) || page === null) {
    return academicReply({error:'Choose a valid camp and history CSV downloads page.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'medical');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_medical_camp_log_export_csv_downloads',{
      p_workspace:workspaceId, p_revision:scope.revision, p_actor:scope.userId, p_member:scope.memberId,
      p_campus:campus, p_camp:camp, p_page:page,
    });
    if (error?.code === '42501') return academicReply({error:'This camp is outside your assigned access.'},403);
    if (error?.code === '40001') return academicReply({error:error.message},409);
    if (error) throw error;
    return academicReply(data);
  } catch {
    return academicReply({error:'History CSV downloads could not be loaded. Try again shortly.'},503);
  }
}
