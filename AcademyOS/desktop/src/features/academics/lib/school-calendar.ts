import type {CalendarExam} from '@/features/exams/lib/exam-datesheets';
import type {CalendarMeeting} from '@/features/communications/lib/parent-teacher-meetings';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';

export const firstCalendarMonth='1900-01';
export const lastCalendarMonth='2100-12';
export const schoolCalendarKinds={event:'School event',staff_meeting:'Staff meeting'} as const;
export type SchoolCalendarKind=keyof typeof schoolCalendarKinds;
export type CalendarEventInput={
  title:string;kind:SchoolCalendarKind;campusId:string|null;date:string;startsAt:string|null;endsAt:string|null;
  location:string;details:string;
};
export type SchoolCalendarEvent=CalendarEventInput & {id:string;revision:number;campusName:string|null};
export type SchoolCalendarData={
  academic:{name:string|null;start:string|null;end:string|null};
  holidays:{id:string;name:string;date:string}[];
  events:SchoolCalendarEvent[];
  exams?:CalendarExam[];
  meetings?:CalendarMeeting[];
  campuses:{id:string;name:string}[];
  month:string;today:string;timezone:string;
};

export function validCalendarMonth(value:unknown):value is string {
  return typeof value==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) &&
    value>=firstCalendarMonth && value<=lastCalendarMonth;
}

const validTime=(value:unknown):value is string=>typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const singleLine=(value:string)=>!/[\u0000-\u001f\u007f]/.test(value);

export function parseCalendarEvent(value:unknown):CalendarEventInput|null {
  if (!value || typeof value!=='object' || Array.isArray(value)) return null;
  const {title,kind,campusId,date,startsAt,endsAt,location,details}=value as Partial<Record<keyof CalendarEventInput,unknown>>;
  if (typeof title!=='string' || title.trim().length<3 || title.trim().length>120 || !singleLine(title.trim()) ||
      (kind!=='event' && kind!=='staff_meeting') || !validTaskDate(date) || !validCalendarMonth(date.slice(0,7)) ||
      (campusId!==null && (typeof campusId!=='string' || campusId.trim()!==campusId || !campusId || campusId.length>64 || !singleLine(campusId))) ||
      !((startsAt===null && endsAt===null) || (validTime(startsAt) && validTime(endsAt) && startsAt<endsAt)) ||
      typeof location!=='string' || location.trim().length>120 || !singleLine(location.trim()) ||
      typeof details!=='string' || details.trim().length>1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(details)) return null;
  return {title:title.trim(),kind,campusId,date,startsAt,endsAt,location:location.trim(),details:details.trim()};
}
