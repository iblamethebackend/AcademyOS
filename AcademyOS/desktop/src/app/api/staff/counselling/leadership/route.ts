import type {NextRequest} from 'next/server';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {counsellingError} from '@/lib/supabase/counselling';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const audience = params.get('audience');
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || (audience!=='director' && audience!=='principal')) {
    return academicReply({error:'Choose a valid leadership workspace.'},400);
  }
  try {
    const scope = await academicScope(workspaceId,audience);
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_counselling_leadership_trends',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:audience==='director'?'Director':'Principal',
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}
