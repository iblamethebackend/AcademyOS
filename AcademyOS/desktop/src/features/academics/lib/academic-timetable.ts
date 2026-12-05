import { schoolClassName } from '@/features/school-setup/lib/classes';
import { validSchoolTimezone } from '@/shared/lib/school-timezones';
import { schoolDate, validTaskDate } from '@/features/staff-shell/lib/staff-tasks';
import { assignedWorkspaceRoles, type WorkspaceRoleConfiguration } from '@/features/people/lib/workspace-roles';

export const attendanceMarks = ['Unmarked', 'Present', 'Absent', 'Late', 'Excused', 'Not scheduled'] as const;
export type AttendanceMark = (typeof attendanceMarks)[number];
export type AttendanceEntry = { studentId: string; status: AttendanceMark };
export type RegisterStatus = 'draft' | 'finalized';

export type PeriodDetails = {
  classId: string;
  teacherId: string;
  date: string;
  subject: string;
  startsAt: string;
  endsAt: string;
  room: string;
};

export type TimetablePeriod = PeriodDetails & {
  id: string; revision: number; className: string; teacherName: string;
  cover?: { teacherId: string; teacherName: string };
};
export type Timetable = { periods: TimetablePeriod[]; today: string; from: string; through: string };
export type AttendanceRegister = {
  period: TimetablePeriod;
  students: {id: string; name: string; admissionNo: string; approvedLeave?: boolean}[];
  entries: AttendanceEntry[];
  status: RegisterStatus;
  revision: number;
  finalizedAt: string | null;
  today: string;
};

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function academicTimezone(state: WorkspaceRoleConfiguration) {
  const timezone = state.school.timezone;
  return validSchoolTimezone(timezone) ? timezone : 'UTC';
}

export function academicToday(state: WorkspaceRoleConfiguration, now?: Date) {
  return schoolDate(academicTimezone(state), now);
}

export function shiftSchoolDate(date: string, days: number) {
  const instant = new Date(date + 'T00:00:00Z');
  instant.setUTCDate(instant.getUTCDate() + days);
  return instant.toISOString().slice(0, 10);
}

export function schoolWeek(date: string) {
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  const from = shiftSchoolDate(date, -((weekday + 6) % 7));
  return {from, through: shiftSchoolDate(from, 6)};
}

export function periodTeacherSubjects(state: WorkspaceRoleConfiguration, classId: string, teacherId: string) {
  const schoolClass = state.classes?.find(item => item.id === classId);
  const member = state.members.find(item => item.id === teacherId);
  if (!schoolClass || !member || member.status === 'Revoked' ||
    (member.role !== 'Teacher' && !member.additionalRoles?.includes('Teacher') &&
      !assignedWorkspaceRoles(state, teacherId).includes('Teacher'))) return [];
  const assigned = new Set(schoolClass.subjectTeachers?.filter(item => item.memberId === teacherId).map(item => item.subject));
  return state.academic.subjects.filter(subject => assigned.has(subject));
}

export function validatePeriod(state: WorkspaceRoleConfiguration, value: unknown): PeriodDetails {
  const period = value as Partial<PeriodDetails> | null;
  if (!period || typeof period.classId !== 'string' || typeof period.teacherId !== 'string' ||
    typeof period.subject !== 'string' || typeof period.room !== 'string' ||
    typeof period.startsAt !== 'string' || typeof period.endsAt !== 'string' ||
    !validTaskDate(period.date)) throw new Error('Complete the class, subject, teacher, date and time.');
  if (!hhmm.test(period.startsAt) || !hhmm.test(period.endsAt) || period.startsAt >= period.endsAt)
    throw new Error('The period must end after it starts.');
  if (period.room.trim().length > 60) throw new Error('Use 60 characters or fewer for the room.');
  if (!periodTeacherSubjects(state, period.classId, period.teacherId).includes(period.subject))
    throw new Error('Choose a teacher assigned to this class and subject.');
  const {start, end, week, holidays} = state.academic;
  const weekday = weekdays[new Date(period.date + 'T00:00:00Z').getUTCDay()];
  if ((validTaskDate(start) && period.date < start) || (validTaskDate(end) && period.date > end))
    throw new Error('Choose a date in the school’s academic year.');
  if ((week.length && !week.includes(weekday)) || holidays.some(holiday => holiday.date === period.date))
    throw new Error('Choose a school working day.');
  return {classId: period.classId, teacherId: period.teacherId, subject: period.subject, date: period.date,
    startsAt: period.startsAt, endsAt: period.endsAt, room: period.room.trim()};
}

export function periodLabels(state: WorkspaceRoleConfiguration, classId: string, teacherId: string) {
  const schoolClass = state.classes?.find(item => item.id === classId);
  return {
    className: schoolClass ? schoolClassName(schoolClass) : 'Class no longer listed',
    teacherName: state.members.find(item => item.id === teacherId)?.name || 'Teacher no longer listed',
  };
}

export function validateAttendance(entries: unknown, roster: readonly {id:string}[], status: RegisterStatus) {
  if (!Array.isArray(entries) || !roster.length || entries.length !== roster.length)
    throw new Error('Reload the register to see the current class roster.');
  const remaining = new Set(roster.map(student => student.id));
  const marked: AttendanceEntry[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.studentId !== 'string' || !remaining.delete(entry.studentId) || !attendanceMarks.includes(entry.status))
      throw new Error('Check each student’s attendance status.');
    if (status === 'finalized' && entry.status === 'Unmarked')
      throw new Error('Mark every student before finalizing.');
    marked.push({studentId: entry.studentId, status: entry.status});
  }
  return marked;
}
