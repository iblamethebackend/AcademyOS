import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone,shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {rosterStudents,schoolClassName} from '@/features/school-setup/lib/classes';
import type {DirectorAbsences,DirectorDay,DirectorRecords} from '@/features/director/lib/director-today';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function directorError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === 'PGRST202' || code === '42P01' || code === '42883')
    return academicReply({error:'Director Today is waiting for the school database update.'},503);
  return academicReply({error:'School activity could not be loaded. Try again shortly.'},503);
}

export async function GET(request: NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  if (!workspaceIdPattern.test(workspaceId)) return academicReply({error:'Choose a valid school.'},400);
  try {
    const access = await academicScope(workspaceId,'director');
    if (access.failure) return access.failure;
    const {state} = access;
    const now = new Date();
    const date = academicToday(state,now);
    const timezone = academicTimezone(state);
    const time = new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
    const {data,error} = await access.admin.rpc('academyos_director_today',{p_workspace:workspaceId,p_date:date,p_timezone:timezone});
    if (error) throw error;
    if (!data) return directorError(undefined);

    const activities = data as DirectorRecords;
    const teacherIds = new Set([
      ...activities.periods.flatMap(period=>[period.teacherId,period.coverTeacherId]),
      ...activities.homework.map(record=>record.teacherId),
      ...activities.marks.map(record=>record.teacherId),
    ]);
    const studentIds = new Set(state.students.map(student=>student.id));
    const classList = state.classes ?? [];
    const until = shiftSchoolDate(date,30);
    const snapshot: DirectorDay = {
      ...activities,date,time,schoolStudents:studentIds.size,
      campuses:state.campuses.map(({id,name})=>({id,name})),
      classes:Object.fromEntries(classList.map(cls=>[cls.id,{name:schoolClassName(cls),campusId:cls.campusId || null,
        students:cls.studentIds?.filter(id=>studentIds.has(id)).length ?? 0}])),
      teachers:Object.fromEntries(state.members.filter(member=>teacherIds.has(member.id)).map(({id,name})=>[id,name])),
      holidays:state.academic.holidays.filter(holiday=>validTaskDate(holiday.date) && holiday.date>=date && holiday.date<=until)
        .sort((first,second)=>first.date.localeCompare(second.date)).slice(0,5),
    };
    return academicReply(snapshot);
  } catch (error) {
    return directorError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,periodId} = body ?? {};
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId) ||
      typeof periodId !== 'string' || !workspaceIdPattern.test(periodId)) return academicReply({error:'Choose a valid period.'},400);
  try {
    const access = await academicScope(workspaceId,'director');
    if (access.failure) return access.failure;
    const {data,error} = await access.admin.rpc('academyos_director_absent_students',{
      p_workspace:workspaceId,p_workspace_revision:access.revision,p_period:periodId,
      p_date:academicToday(access.state),p_actor:access.userId,
    });
    if (error) throw error;
    const result = data?.[0];
    const schoolClass = result && access.state.classes?.find(cls=>cls.id===result.class_id);
    if (!result || !schoolClass) return academicReply({error:'This finalized period is unavailable today.'},404);
    const absentIds = new Set(result.student_ids as string[]);
    const response: DirectorAbsences = {className:schoolClassName(schoolClass),
      students:rosterStudents(access.state,schoolClass).filter(student=>absentIds.has(student.id))
        .map(({id,name,admissionNo})=>({id,name,admissionNo})),
    };
    return academicReply(response);
  } catch (error) {
    return directorError(error);
  }
}
