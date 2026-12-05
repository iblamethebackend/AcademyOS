import type { NextRequest } from 'next/server';
import { academicToday, validatePeriod, type PeriodDetails } from '@/features/academics/lib/academic-timetable';
import { isSameOrigin } from '@/server/http/request-origin';
import { validTaskDate } from '@/features/staff-shell/lib/staff-tasks';
import { academicDatabaseError, academicReply, academicScope, readPeriods } from '@/server/tenancy/academic-scope';
import { workspaceIdPattern } from '@/features/people/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const date = request.nextUrl.searchParams.get('date');
  if (!workspaceIdPattern.test(workspaceId) || (date !== null && !validTaskDate(date)))
    return academicReply({error:'Choose a school and timetable date.'},400);
  try {
    const scope = await academicScope(workspaceId,'owner');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    const from = date ?? today;
    return academicReply({periods:await readPeriods(scope,workspaceId,from,from),today,from,through:from});
  } catch (error) {
    return academicDatabaseError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(() => null);
  if (typeof body?.workspaceId !== 'string' || !workspaceIdPattern.test(body.workspaceId) ||
    (body.operation !== 'save' && body.operation !== 'delete') ||
    (body.periodId !== null && (typeof body.periodId !== 'string' || !workspaceIdPattern.test(body.periodId))) ||
    (body.periodId === null ? body.revision !== 0 || body.operation !== 'save' :
      !Number.isSafeInteger(body.revision) || body.revision < 1))
    return academicReply({error:'Choose a valid school timetable period.'},400);
  try {
    const scope = await academicScope(body.workspaceId,'owner');
    if (scope.failure) return scope.failure;
    let details: PeriodDetails | null = null;
    if (body.operation === 'save') {
      try { details = validatePeriod(scope.state,body.details); }
      catch (error) { return academicReply({error:(error as Error).message},400); }
    }
    const {error} = await scope.admin.rpc('academyos_save_timetable_period',{
      p_workspace:body.workspaceId,p_owner:scope.userId,p_workspace_revision:scope.revision,
      p_period:body.periodId,p_expected_revision:body.revision,p_operation:body.operation,p_details:details,
    });
    return error ? academicDatabaseError(error) : academicReply({saved:true});
  } catch (error) {
    return academicDatabaseError(error);
  }
}
