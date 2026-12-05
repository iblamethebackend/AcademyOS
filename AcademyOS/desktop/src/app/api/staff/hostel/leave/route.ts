import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {hostelLeaveViews} from '@/features/hostel/lib/hostel-leave';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const schoolTime=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;

function textValue(value:unknown,max:number) {
  if (typeof value!=='string') return undefined;
  const text=value.trim();
  return text && text.length<=max && !/[\u0000-\u001f\u007f]/.test(text)?text:undefined;
}

function validSchoolTime(value:unknown):value is string {
  return typeof value==='string' && schoolTime.test(value) && !value.startsWith('0000-') && validTaskDate(value.slice(0,10));
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose a leave request at an assigned campus.'},403);
  if (code==='40001' || code==='23505') return academicReply({error:message||'This request changed. Refresh the leave register.'},409);
  if (code==='22023') return academicReply({error:message||'Check the leave details.'},400);
  if (code==='23502' || code==='23514') return academicReply({error:'Check the leave details and times.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Hostel leave will be available after the database update.'},503);
  return academicReply({error:'The hostel leave register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const view=params.get('view')??'pending',query=(params.get('q')??'').trim(),page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || (campus!==null && !textValue(campus,64)) ||
    (!Object.hasOwn(hostelLeaveViews,view) && view!=='students') || (query && !textValue(query,100)) ||
    !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid hostel leave view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hostel_leave',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_page:page,p_query:query,p_timezone:academicTimezone(scope.state),
    });
    return error?failure(error):academicReply(data);
  } catch (caught) {return failure(caught)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  if (!uuid(workspaceId) || !uuid(id) || !['request','approve','decline','depart','return'].includes(action))
    return academicReply({error:'Choose a valid hostel leave action.'},400);

  let values:Record<string,string>={};
  if (action==='request') {
    const {assignmentId,startsAt,expectedReturnAt}=body;
    const reason=textValue(body.reason,300);
    if (!uuid(assignmentId) || !validSchoolTime(startsAt) || !validSchoolTime(expectedReturnAt) ||
      startsAt>=expectedReturnAt || !reason)
      return academicReply({error:'Choose a student and enter a reason and return time after departure.'},400);
    values={assignmentId,startsAt,expectedReturnAt,reason};
  } else if (action==='decline') {
    const reason=textValue(body.reason,300);
    if (!reason) return academicReply({error:'Enter a reason for declining this request.'},400);
    values={reason};
  }

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hostel_leave',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_timezone:academicTimezone(scope.state),p_values:values,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (caught) {return failure(caught)}
}
