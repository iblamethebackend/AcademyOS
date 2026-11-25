import type { NextRequest } from 'next/server';
import { academicToday, schoolWeek } from '@/lib/academic-timetable';
import { validTaskDate } from '@/lib/staff-tasks';
import { academicDatabaseError, academicReply, academicScope, readPeriods } from '@/lib/supabase/academic-timetable';
import { workspaceIdPattern } from '@/lib/workspace-roles';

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
