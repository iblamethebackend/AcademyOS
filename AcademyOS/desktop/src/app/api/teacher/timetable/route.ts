import type { NextRequest } from 'next/server';
import { academicToday, schoolWeek } from '@/features/academics/lib/academic-timetable';
import { validTaskDate } from '@/features/staff-shell/lib/staff-tasks';
import { academicDatabaseError, academicScope, readPeriods } from '@/server/tenancy/academic-scope';
import { workspaceIdPattern } from '@/shared/lib/ids';
import { academicReply } from '@/server/http/reply';

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const date = request.nextUrl.searchParams.get('date');
  if (!workspaceIdPattern.test(workspaceId) || (date !== null && !validTaskDate(date)))
    return academicReply({error:'Choose a school and timetable date.'},400);
  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    const {from,through} = schoolWeek(date ?? today);
    return academicReply({periods:await readPeriods(scope,workspaceId,from,through),today,from,through});
  } catch (error) {
    return academicDatabaseError(error);
  }
}
