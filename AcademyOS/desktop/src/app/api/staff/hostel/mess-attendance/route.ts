import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isHostelMeal} from '@/features/hostel/lib/hostel';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose a student at an assigned campus.'},403);
  if (code==='40001' || code==='23505') return academicReply({error:message||'The attendance mark changed. Refresh the roster.'},409);
  if (code==='22023' || code==='23514' || code==='23502') return academicReply({error:'Check the meal attendance details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Mess attendance will be available after the database update.'},503);
  return academicReply({error:'Mess attendance could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const meal=params.get('meal')??'breakfast',page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !isHostelMeal(meal) || (campus!==null && (!campus.trim() || campus.length>64 || /[\u0000-\u001f\u007f]/.test(campus))) ||
    !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid campus and meal.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hostel_mess_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_date:academicToday(scope.state),p_meal:meal,p_page:page,
    });
    return error?failure(error):academicReply(data);
  } catch (caught) {return failure(caught)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,assignmentId,date,meal,status,revision}=body??{};
  if (!uuid(workspaceId) || !uuid(assignmentId) || !validTaskDate(date) || !isHostelMeal(meal) ||
    (status!=='present' && status!=='absent') || !Number.isInteger(revision) || revision<0 || revision>=2147483647)
    return academicReply({error:'Choose a meal and mark the student present or absent.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    if (date!==today)
      return academicReply({error:'The school date changed. Review today’s roster and try again.'},409);
    const {error}=await scope.admin.rpc('academyos_mark_hostel_mess_attendance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_assignment:assignmentId,p_date:today,p_meal:meal,p_status:status,p_expected:revision,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (caught) {return failure(caught)}
}
