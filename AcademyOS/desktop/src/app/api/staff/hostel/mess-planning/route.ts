import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isHostelMeal} from '@/features/hostel/lib/hostel';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const validCampus=(value:unknown):value is string=>typeof value==='string' && !!value.trim()
  && value.length<=64 && !/[\u0000-\u001f\u007f]/.test(value);
const validMenuDate=(value:unknown):value is string=>validTaskDate(value) && !value.startsWith('0000-');

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose a campus assigned to you.'},403);
  if (code==='40001' || code==='23505') return academicReply({error:message||'This menu changed. Refresh the meal planner.'},409);
  if (code==='22023' || code==='23514' || code==='23502') return academicReply({error:'Check the menu details and date.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Mess planning will be available after the database update.'},503);
  return academicReply({error:'Mess menus could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),date=params.get('date');
  if (!uuid(workspaceId) || (campus!==null && !validCampus(campus)) || (date!==null && !validMenuDate(date)))
    return academicReply({error:'Choose a valid campus and menu date.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hostel_mess_menus',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_today:academicToday(scope.state),p_date:date,
    });
    return error?failure(error):academicReply(data);
  } catch (caught) {return failure(caught)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,date,meal,revision}=body??{};
  const menu=typeof body?.menu==='string'?body.menu.replace(/\r\n?/g,'\n').trim():'';
  if (!uuid(workspaceId) || !validCampus(campusId) || !isHostelMeal(meal) || !validMenuDate(date) ||
    !menu || menu.length>1000 || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(menu) ||
    !Number.isInteger(revision) || revision<0 || revision>=2147483647)
    return academicReply({error:'Choose a date and meal, then enter a menu of up to 1,000 characters.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_hostel_mess_menu',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_today:academicToday(scope.state),p_date:date,p_meal:meal,p_menu:menu,p_expected:revision,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (caught) {return failure(caught)}
}
