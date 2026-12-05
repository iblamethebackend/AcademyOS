import {validCalendarMonth} from '@/features/academics/lib/school-calendar';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';

export type MeetingSlotInput={classId:string;date:string;startsAt:string;endsAt:string;location:string};
export type CalendarMeeting=Omit<MeetingSlotInput,'classId'> & {id:string;className:string;participant:string|null};
export type MeetingSlot=Omit<CalendarMeeting,'participant'> & {
  revision:number;booked:boolean;teacherName?:string|null;studentName?:string|null;
};
export type MeetingSlots={slots:MeetingSlot[];hasMore:boolean;timezone:string};
export type TeacherMeetingSlots=MeetingSlots & {classes:{id:string;name:string}[];today:string};

const validTime=(value:unknown):value is string=>typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
export function parseMeetingSlot(value:unknown):MeetingSlotInput|null {
  if (!value||typeof value!=='object'||Array.isArray(value)) return null;
  const {classId,date,startsAt,endsAt,location}=value as Partial<Record<keyof MeetingSlotInput,unknown>>;
  if (typeof classId!=='string'||classId.trim()!==classId||!classId||classId.length>64||/[\u0000-\u001f\u007f]/.test(classId)||
      !validTaskDate(date)||!validCalendarMonth(date.slice(0,7))||!validTime(startsAt)||!validTime(endsAt)||
      startsAt>=endsAt||typeof location!=='string'||location.trim().length>120||/[\u0000-\u001f\u007f]/.test(location.trim())) return null;
  return {classId,date,startsAt,endsAt,location:location.trim()};
}
