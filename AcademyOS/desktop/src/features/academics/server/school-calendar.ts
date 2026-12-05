import 'server-only';

import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {type SchoolCalendarData,validCalendarMonth} from '@/features/academics/lib/school-calendar';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import type {WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {academicReply} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

export function calendarContext(state:WorkspaceRoleConfiguration,month:string|null) {
  const today=academicToday(state);
  return {month:month??today.slice(0,7),today,timezone:academicTimezone(state)};
}

export function schoolCalendarReply(data:unknown,context:ReturnType<typeof calendarContext>) {
  const calendar=data as Omit<SchoolCalendarData,'month'|'today'|'timezone'>;
  const {start,end}=calendar.academic;
  return academicReply({...calendar,...context,
    academic:{...calendar.academic,
      start:validTaskDate(start)?start:null,end:validTaskDate(end)?end:null},
    holidays:calendar.holidays.filter(holiday=>validTaskDate(holiday.date)&&validCalendarMonth(holiday.date.slice(0,7))&&holiday.name),
  });
}

export function schoolCalendarError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='40001') return academicReply({error:message||'The calendar changed. Refresh and try again.'},409);
  if (code==='42501') return academicReply({error:message||'This school calendar is unavailable.'},403);
  if (code==='22023') return academicReply({error:message||'Check the calendar details.'},400);
  if (code==='22007'||code==='22008'||code==='23514')
    return academicReply({error:'Check the event’s date, campus and times.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The school calendar is waiting for the school database update.'},503);
  return academicReply({error:'The school calendar could not be reached. Try again.'},503);
}
