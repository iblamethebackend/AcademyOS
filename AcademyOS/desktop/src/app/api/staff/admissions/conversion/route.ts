import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone,shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {approvalRoles} from '@/features/communications/lib/approvals';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';
import {routeFailure} from '@/server/http/failure';

function failure(error:unknown) {
  return routeFailure(error,[
    {code:'40001',status:409,db:'only'},
    {code:'22023',status:400,db:'only'},
    {code:'42501',status:403,db:'only'},
  ],{missing:'Admissions conversion is waiting for the school database update.',unreachable:'Admissions conversion could not be reached. Try again shortly.'});
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const audience = params.get('audience');
  const start = params.get('from');
  const end = params.get('through');
  const grade = params.get('grade');
  const campus = params.get('campus');
  const unassigned = params.get('unassigned');
  if (!workspaceIdPattern.test(workspaceId) || (audience!=='director' && audience!=='principal')) {
    return academicReply({error:'Choose a valid leadership workspace.'},400);
  }
  if ((start!==null || end!==null) && (!validTaskDate(start) || !validTaskDate(end) || start<'0001-01-01' || start>end)) {
    return academicReply({error:'Choose an enquiry date range with the start on or before the end.'},400);
  }
  if ((grade!==null && (!grade || grade.length>40 || /[\u0000-\u001f\u007f]/.test(grade))) ||
      (campus!==null && (!campus || campus.length>64 || /[\u0000-\u001f\u007f]/.test(campus))) ||
      (unassigned!==null && (unassigned!=='true' || campus!==null))) {
    return academicReply({error:'Choose a valid grade or campus.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,audience);
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    const through = end ?? today;
    const from = start ?? shiftSchoolDate(today,-29);
    if (through>today) return academicReply({error:'Choose an end date on or before today.'},400);
    const {data,error} = await scope.admin.rpc('academyos_admissions_conversion',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:approvalRoles[audience],p_from:from,p_through:through,p_timezone:academicTimezone(scope.state),
      p_grade:grade,p_campus:campus,p_unassigned:unassigned==='true',
    });
    return error ? failure(error) : academicReply({...data,from,through,today});
  } catch (error) {
    return failure(error);
  }
}
