import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

function participationError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Participation sharing is waiting for the school database update.'
    :'The participation list could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId=request.nextUrl.searchParams.get('workspaceId');
  const performanceId=request.nextUrl.searchParams.get('performance');
  if (!uuid(workspaceId) || !uuid(performanceId)) return academicReply({error:'Choose a school and performance.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_arts_participation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_performance:performanceId,
    });
    return error?participationError(error):academicReply(data);
  } catch (error) {
    return participationError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,performanceId,action,revision,token}=body ?? {};
  if (!uuid(workspaceId) || !uuid(performanceId) || (action!=='publish'&&action!=='withdraw') ||
    !Number.isInteger(revision) || revision<0 || revision>=2147483647 ||
    (action==='publish' && (typeof token!=='string' || !/^[a-f0-9]{32}$/.test(token))))
    return academicReply({error:'Refresh the participation list before changing its sharing status.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_arts_participation',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_performance:performanceId,p_share_revision:revision,p_action:action,p_token:action==='publish'?token:null,
    });
    return error?participationError(error):academicReply({saved:true});
  } catch (error) {
    return participationError(error);
  }
}
