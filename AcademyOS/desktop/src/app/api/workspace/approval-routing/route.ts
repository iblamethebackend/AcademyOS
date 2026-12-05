import type {NextRequest} from 'next/server';
import {approvalWorkflows} from '@/features/communications/lib/approvals';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {approvalError} from '@/features/communications/server/approvals';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  if (!workspaceIdPattern.test(workspaceId)) return academicReply({error:'Choose a valid school.'},400);
  try {
    const scope = await academicScope(workspaceId,'owner');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.from('academyos_approval_routes').select('campus_id,workflow,reviewer,revision')
      .eq('workspace_id',workspaceId);
    return error ? approvalError(error) : academicReply({campuses:scope.state.campuses.map(({id,name})=>({id,name})),rules:data ?? []});
  } catch (error) {
    return approvalError(error);
  }
}

export async function PATCH(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,workflow,reviewer,revision} = await request.json().catch(()=>null) ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof campus!=='string' ||
      !campus || campus.length>64 || campus.includes('\0') || typeof workflow!=='string' ||
      !Object.hasOwn(approvalWorkflows,workflow) || (reviewer!=='Principal'&&reviewer!=='Director') ||
      !Number.isInteger(revision) || revision<0 || revision>2147483646)
    return academicReply({error:'Choose a valid campus and approval role.'},400);
  try {
    const scope = await academicScope(workspaceId,'owner');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_set_approval_route',{
      p_workspace:workspaceId,p_owner:scope.userId,p_campus:campus,p_workflow:workflow,p_reviewer:reviewer,p_revision:revision,
    });
    return error ? approvalError(error) : academicReply({saved:true});
  } catch (error) {
    return approvalError(error);
  }
}
