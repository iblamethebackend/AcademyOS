import type { NextRequest } from 'next/server';
import { academicToday, validateAttendance, type AttendanceEntry, type AttendanceRegister } from '@/features/academics/lib/academic-timetable';
import { rosterStudents } from '@/features/school-setup/lib/classes';
import { isSameOrigin } from '@/server/http/request-origin';
import { academicDatabaseError, academicReply, academicScope, assignedPeriod, periodView } from '@/server/tenancy/academic-scope';
import { workspaceIdPattern } from '@/features/people/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  const periodId = request.nextUrl.searchParams.get('periodId') ?? '';
  if (!workspaceIdPattern.test(workspaceId) || !workspaceIdPattern.test(periodId))
    return academicReply({error:'Choose a scheduled period.'},400);
  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const period = await assignedPeriod(scope,workspaceId,periodId);
    if (!period) return academicReply({error:'This period is outside your current teaching assignments.'},404);
    const schoolClass = scope.state.classes!.find(item => item.id === period.class_id)!;
    const roster = rosterStudents(scope.state,schoolClass);
    const [{data,error}, leave] = await Promise.all([
      scope.admin.from('academyos_attendance_registers')
        .select('status,revision,finalized_at,academyos_attendance_entries(student_id,status)')
        .eq('period_id',periodId).maybeSingle(),
      scope.admin.rpc('academyos_attendance_approved_leave', {
        p_workspace:workspaceId,p_revision:scope.revision,p_period:periodId,
        p_period_revision:period.revision,p_member:scope.teacherId,
      }),
    ]);
    if (error) throw error;
    if (leave.error && leave.error.code !== 'PGRST202') throw leave.error;
    const approved = new Set<string>(leave.data ?? []);
    const entries: AttendanceEntry[] = (data?.academyos_attendance_entries ?? []).map(item => ({studentId:item.student_id,status:item.status}));
    const savedIds = new Set(entries.map(entry => entry.studentId));
    const students = data?.status === 'finalized' ? roster.filter(student => savedIds.has(student.id)) : roster;
    const visibleIds = new Set(students.map(student => student.id));
    const register: AttendanceRegister = {
      period:periodView(period,scope.state),status:data?.status ?? 'draft',revision:data?.revision ?? 0,
      students:students.map(({id,name,admissionNo})=>({id,name,admissionNo,...(approved.has(id) && {approvedLeave:true})})),
      entries:entries.filter(entry => visibleIds.has(entry.studentId)),finalizedAt:data?.finalized_at ?? null,
      today:academicToday(scope.state),
    };
    return academicReply(register);
  } catch (error) {
    return academicDatabaseError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(() => null);
  if (typeof body?.workspaceId !== 'string' || !workspaceIdPattern.test(body.workspaceId) ||
    typeof body.periodId !== 'string' || !workspaceIdPattern.test(body.periodId) ||
    !Number.isSafeInteger(body.periodRevision) || body.periodRevision < 1 ||
    !Number.isSafeInteger(body.revision) || body.revision < 0 ||
    (body.status !== 'draft' && body.status !== 'finalized'))
    return academicReply({error:'Choose a valid attendance register.'},400);
  try {
    const scope = await academicScope(body.workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const period = await assignedPeriod(scope,body.workspaceId,body.periodId);
    if (!period) return academicReply({error:'This period is outside your current teaching assignments.'},404);
    if (period.school_date > academicToday(scope.state))
      return academicReply({error:'Attendance opens on the day of the period.'},400);
    const schoolClass = scope.state.classes!.find(item => item.id === period.class_id)!;
    let entries: AttendanceEntry[];
    try { entries = validateAttendance(body.entries,rosterStudents(scope.state,schoolClass),body.status); }
    catch (error) { return academicReply({error:(error as Error).message},400); }
    const {error} = await scope.admin.rpc('academyos_save_attendance_register',{
      p_workspace:body.workspaceId,p_workspace_revision:scope.revision,p_period:body.periodId,
      p_period_revision:body.periodRevision,p_teacher_member:scope.teacherId,p_user:scope.userId,
      p_expected_revision:body.revision,p_status:body.status,p_entries:entries,
    });
    return error ? academicDatabaseError(error) : academicReply({saved:true});
  } catch (error) {
    return academicDatabaseError(error);
  }
}
