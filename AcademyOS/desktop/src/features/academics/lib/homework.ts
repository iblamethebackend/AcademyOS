import {periodTeacherSubjects} from './academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import type {WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';

export const homeworkPageSize = 20;

export type HomeworkScope = {classId: string; className: string; subject: string};
export type HomeworkDraft = Pick<HomeworkScope, 'classId' | 'subject'> & {
  title: string; instructions: string; dueDate: string; maxPoints: number;
};
export type Homework = HomeworkDraft & {
  id: string; status: 'draft' | 'published' | 'closed'; revision: number;
};
export type HomeworkReview = {
  status: 'not_received' | 'received' | 'graded'; score: number | null; feedback: string;
};
export type HomeworkStudent = {
  id: string; name: string; admissionNo: string; review: (HomeworkReview & {revision: number}) | null;
};
export type HomeworkList = {
  scopes: HomeworkScope[]; selected: HomeworkScope | null; items: Homework[]; hasMore: boolean; today: string;
};
export type HomeworkDetail = {homework: Homework; scope: HomeworkScope; students: HomeworkStudent[]};

export function homeworkScopes(state: WorkspaceRoleConfiguration, teacherId: string): HomeworkScope[] {
  return (state.classes ?? []).flatMap(cls =>
    periodTeacherSubjects(state,cls.id,teacherId).map(subject => ({classId:cls.id,className:schoolClassName(cls),subject})));
}

export function readHomeworkDraft(value: unknown): HomeworkDraft | null {
  const draft = value as Partial<HomeworkDraft> | null;
  if (typeof draft?.classId !== 'string' || typeof draft.subject !== 'string' ||
      typeof draft.title !== 'string' || typeof draft.instructions !== 'string' ||
      !validTaskDate(draft.dueDate) || draft.dueDate < '0001-01-01' ||
      typeof draft.maxPoints !== 'number' || !Number.isInteger(draft.maxPoints) || draft.maxPoints < 1 || draft.maxPoints > 1000)
    return null;
  const title = draft.title.trim();
  const instructions = draft.instructions.trim();
  if (title.length < 3 || title.length > 120 || !instructions || instructions.length > 3000 ||
      title.includes('\0') || instructions.includes('\0')) return null;
  return {classId:draft.classId,subject:draft.subject,title,instructions,dueDate:draft.dueDate,maxPoints:draft.maxPoints};
}

export function readHomeworkReview(value: unknown, maxPoints: number): HomeworkReview | null {
  const review = value as Partial<HomeworkReview> | null;
  if (typeof review?.feedback !== 'string' || review.feedback.length > 2000 || review.feedback.includes('\0')) return null;
  if (review.status === 'graded' && typeof review.score === 'number' &&
      Number.isInteger(review.score) && review.score >= 0 && review.score <= maxPoints) {
    return {status:review.status,score:review.score,feedback:review.feedback.trim()};
  }
  if ((review.status === 'received' || review.status === 'not_received') && review.score === null && !review.feedback.trim())
    return {status:review.status,score:null,feedback:''};
  return null;
}
