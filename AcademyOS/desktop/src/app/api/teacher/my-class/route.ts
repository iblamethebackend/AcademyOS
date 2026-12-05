import type { NextRequest } from 'next/server';
import { academicToday } from '@/features/academics/lib/academic-timetable';
import type { ClassTeacherOverview, ClassTeacherStudent, DailyClassMark } from '@/features/teacher/lib/class-teacher';
import { rosterStudents } from '@/features/school-setup/lib/classes';
import { validTaskDate } from '@/features/staff-shell/lib/staff-tasks';
import { academicScope } from '@/server/tenancy/academic-scope';
import { workspaceIdPattern } from '@/shared/lib/ids';
import { academicReply } from '@/server/http/reply';

type ClassRecords = {
  marks: (DailyClassMark & { studentId: string })[];
  contacts: { studentId: string; email: string }[];
};

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const workspaceId = searchParams.get('workspaceId') ?? '';
  const classId = searchParams.get('classId') ?? '';
  const month = searchParams.get('month');
  const fromMonth = month === null ? null : month + '-01';
  if (!workspaceIdPattern.test(workspaceId) || !classId.trim() || classId.length > 64 ||
    (fromMonth !== null && (!validTaskDate(fromMonth) || fromMonth < '0001-01-01'))) {
    return academicReply({ error: 'Choose a class and a valid month.' }, 400);
  }

  try {
    const scope = await academicScope(workspaceId, 'teacher');
    if (scope.failure) return scope.failure;
    const teacherId = scope.teacherId;
    const schoolClass = scope.state.classes?.find(item => item.id === classId && item.classTeacherId === teacherId);
    if (!teacherId || !schoolClass) {
      return academicReply({ error: 'This section is no longer assigned to you as class teacher.' }, 404);
    }

    const today = academicToday(scope.state);
    const from = fromMonth ?? today.slice(0, 7) + '-01';
    if (from > today) return academicReply({ error: 'Choose this month or an earlier month.' }, 400);
    const lastDay = new Date(from + 'T00:00:00Z');
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    const monthEnd = lastDay.toISOString().slice(0, 10);
    const through = monthEnd < today ? monthEnd : today;

    const { data, error } = await scope.admin.rpc('academyos_class_teacher_overview', {
      p_workspace: workspaceId,
      p_revision: scope.revision,
      p_teacher: teacherId,
      p_class: classId,
      p_from: from,
      p_through: through,
    });
    if (error) throw error;
    if (!data) return academicReply({ error: 'School setup changed. Reload this page and try again.' }, 409);

    const records = data as ClassRecords;
    const students = new Map<string, ClassTeacherStudent>(
      rosterStudents(scope.state, schoolClass).map(({ id, name, admissionNo }) =>
        [id, { id, name, admissionNo, marks: [], guardianEmails: [] }]),
    );
    for (const { studentId, date, status } of records.marks) students.get(studentId)?.marks.push({ date, status });
    for (const { studentId, email } of records.contacts) students.get(studentId)?.guardianEmails.push(email);

    return academicReply({ today, from, through, students: [...students.values()] } satisfies ClassTeacherOverview);
  } catch {
    return academicReply({ error: 'My Class could not be loaded. Try again shortly.' }, 503);
  }
}
