import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';

export const gradebookPageSize = 20;
export const markKinds = ['Missing','Score','Absent','Exempt'] as const;
export type MarkKind = (typeof markKinds)[number];
export type MarkEntry = {studentId: string; kind: MarkKind; score: number | null; remark: string};
export type MarkStudent = {id: string; name: string; admissionNo: string; entry: MarkEntry};
export type MarksTarget = {classId: string; className: string; subject: string; teacherId: string; teacherName: string};
export type MarksWindowInput = Pick<MarksTarget,'classId' | 'subject' | 'teacherId'> & {
  title: string; opensOn: string; closesOn: string; maxScore: number;
};
export type MarksWindow = MarksTarget & MarksWindowInput & {
  id: string; revision: number; status: 'Scheduled' | 'Open' | 'Closed' | 'Submitted';
};
export type MarksSheet = {window: MarksWindow; students: MarkStudent[]};
export type TeacherMarks = {windows: MarksWindow[]; hasMore: boolean};
export type DirectorMarks = {
  windows: (MarksWindow & {completed: number; total: number})[];
  hasMore: boolean;
};

export function readMarksWindow(value: unknown, today: string): MarksWindowInput | null {
  const input = value as Partial<MarksWindowInput> | null;
  if (typeof input?.classId !== 'string' || typeof input.subject !== 'string' || typeof input.teacherId !== 'string' ||
      typeof input.title !== 'string' || !validTaskDate(input.opensOn) || !validTaskDate(input.closesOn) ||
      input.opensOn < today || input.opensOn > input.closesOn ||
      typeof input.maxScore !== 'number' || !Number.isInteger(input.maxScore) || input.maxScore < 1 || input.maxScore > 1000)
    return null;
  const title = input.title.trim();
  if (title.length < 3 || title.length > 120 || title.includes('\0')) return null;
  return {classId:input.classId,subject:input.subject,teacherId:input.teacherId,title,
    opensOn:input.opensOn,closesOn:input.closesOn,maxScore:input.maxScore};
}

export function validMarkScore(score: unknown, maxScore: number): score is number {
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= maxScore &&
    Number(score.toFixed(2)) === score;
}

export function readMarksEntries(value: unknown, students: readonly {id:string}[], maxScore: number, submit: boolean): MarkEntry[] | null {
  if (!Array.isArray(value) || value.length > students.length || value.length > 1000 ||
      (submit && (!students.length || students.length !== value.length))) return null;
  const ids = new Set(students.map(student => student.id));
  const entries: MarkEntry[] = [];
  for (const entry of value) {
    if (!entry || !ids.delete(entry.studentId) || !markKinds.includes(entry.kind) || entry.kind === 'Missing' ||
        (entry.kind === 'Score' ? !validMarkScore(entry.score,maxScore) : entry.score !== null) ||
        typeof entry.remark !== 'string' || entry.remark.length > 300 || entry.remark.includes('\0')) return null;
    entries.push({studentId:entry.studentId,kind:entry.kind,score:entry.score,remark:entry.remark.trim()});
  }
  return entries;
}
