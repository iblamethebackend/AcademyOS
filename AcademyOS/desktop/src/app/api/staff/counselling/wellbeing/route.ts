import type {NextRequest} from 'next/server';
import {academicScope} from '@/server/tenancy/academic-scope';
import {counsellingError} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId');
  if (!workspaceId || !workspaceIdPattern.test(workspaceId))
    return academicReply({error:'Choose a valid school.'},400);
  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_wellbeing_trends',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}
