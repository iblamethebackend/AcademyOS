import {validCalendarMonth} from '@/features/academics/lib/school-calendar';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';

export const examStatuses={draft:'Draft',published:'Published',cancelled:'Cancelled'} as const;
export type ExamPeriod='upcoming'|'all';
export type ExamStatus=keyof typeof examStatuses;
export type ExamInput={
  campusId:string;classId:string;title:string;subject:string;date:string;startsAt:string;endsAt:string;room:string;
};
export type CalendarExam=Omit<ExamInput,'campusId'|'classId'> & {id:string;className:string;campusName:string};
export type ExamSession=ExamInput & CalendarExam & {revision:number;status:ExamStatus};
export type ExamDatesheet={
  today:string;through:string;timezone:string;hasMore:boolean;
  exams:ExamSession[];
  campuses:{id:string;name:string}[];
  classes:{id:string;campusId:string;name:string}[];
  subjects:string[];
};

const validTime=(value:unknown):value is string=>typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const cleanText=(value:unknown,max:number,min=0):value is string=>typeof value==='string' &&
  value.trim().length>=min && value.trim().length<=max && !/[\u0000-\u001f\u007f]/.test(value.trim());

export function validExamTarget(value:unknown):value is string {
  return cleanText(value,64,1) && value===value.trim();
}

export function parseExam(value:unknown):ExamInput|null {
  if (!value||typeof value!=='object'||Array.isArray(value)) return null;
  const {campusId,classId,title,subject,date,startsAt,endsAt,room}=value as Partial<Record<keyof ExamInput,unknown>>;
  if (!validExamTarget(campusId)||!validExamTarget(classId)||!cleanText(title,120,3)||!cleanText(subject,80,1)||
      !validTaskDate(date)||!validCalendarMonth(date.slice(0,7))||!validTime(startsAt)||!validTime(endsAt)||
      startsAt>=endsAt||!cleanText(room,120)) return null;
  return {campusId,classId,title:title.trim(),subject:subject.trim(),date,startsAt,endsAt,room:room.trim()};
}
