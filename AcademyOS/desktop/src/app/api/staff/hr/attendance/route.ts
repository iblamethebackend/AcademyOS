import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {staffAttendanceMarks} from '@/features/hr/lib/hr';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const id=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=64&&!/[\u0000-\u001f\u007f]/.test(value);
const day=(value:unknown):value is string=>validTaskDate(value)&&!value.startsWith('0000');
const attendanceRole=(value:unknown):value is 'hr'|'principal'=>value==='hr'||value==='principal';

function attendanceError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose active staff at a campus assigned to you.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Staff attendance is waiting for the school database update.'},503);
  return academicReply({error:'Staff attendance could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const role=params.get('view')??'hr';
  const campus=params.get('campus');
  const date=params.get('date');
  const query=(params.get('q')??'').trim();
  const page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||!attendanceRole(role)||(campus!==null&&!id(campus))||(date!==null&&!day(date))
    ||query.length>100||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid staff attendance view.'},400);
  try {
    const scope=await academicScope(workspaceId,role);
    if(scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    if(date&&date>today) return academicReply({error:'Choose today or an earlier attendance date.'},400);
    const {data,error}=await scope.admin.rpc('academyos_read_hr_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_campus:campus,p_day:date??today,p_query:query,p_page:page,
    });
    return error?attendanceError(error):academicReply({...data,today});
  } catch(error) {return attendanceError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,view,staffId,campus,date,mark,revision}=body??{};
  if(!uuid(workspaceId)||!attendanceRole(view)||!id(staffId)||!id(campus)||!day(date)
    ||typeof mark!=='string'||!Object.hasOwn(staffAttendanceMarks,mark)
    ||!Number.isInteger(revision)||revision<0||revision>=2147483647)
    return academicReply({error:'Choose a staff member, date, and attendance mark.'},400);
  try {
    const scope=await academicScope(workspaceId,view);
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_staff:staffId,p_day:date,p_today:academicToday(scope.state),p_mark:mark,p_mark_revision:revision,
    });
    return error?attendanceError(error):academicReply({saved:true});
  } catch(error) {return attendanceError(error)}
}
