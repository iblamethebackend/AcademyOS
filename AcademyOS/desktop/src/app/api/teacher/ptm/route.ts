import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {parseMeetingSlot} from '@/features/communications/lib/parent-teacher-meetings';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {ptmError} from '@/features/communications/server/parent-teacher-meetings';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),page=params.get('page')??'0';
  if (!isId(workspaceId)||!/^\d{1,5}$/.test(page)||Number(page)>10000)
    return academicReply({error:'Choose a valid school and meeting page.'},400);
  try {
    const scope=await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_teacher_ptm_slots',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_page:Number(page),
    });
    return error?ptmError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {return ptmError(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {workspaceId,id,action,expectedRevision}=payload??{};
  if (!isId(workspaceId)||!isId(id)||(action!=='open'&&action!=='close')||
      !Number.isInteger(expectedRevision)||expectedRevision<0||expectedRevision>2147483646||
      (action==='open')!==(expectedRevision===0))
    return academicReply({error:'Choose a valid meeting slot action.'},400);
  const slot=action==='open'?parseMeetingSlot(payload.slot):null;
  if (action==='open'&&!slot) return academicReply({error:'Choose a class, date and end time after the start.'},400);
  try {
    const scope=await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_teacher_ptm_slot',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_expected:expectedRevision,p_action:action,p_values:slot,
    });
    return error?ptmError(error):academicReply({saved:true});
  } catch (error) {return ptmError(error)}
}
