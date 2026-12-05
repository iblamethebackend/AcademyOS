import type {NextRequest} from 'next/server';
import {counsellingViews} from '@/features/counselling/lib/counselling';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {counsellingBody,counsellingDate,counsellingError,counsellingTime} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const id = params.get('id');
  const kind = params.get('kind');
  const view = params.get('view') ?? 'today';
  const page = medicalPage(params.get('page'));
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || page === null
    || (kind !== null || id !== null
      ? !id || !workspaceIdPattern.test(id) || (kind !== 'session' && kind !== 'referral')
      : !counsellingViews.some(option => option === view))) {
    return academicReply({error:'Choose a valid Counselling view.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const actor = {p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId};
    const {data,error} = kind
      ? await scope.admin.rpc('academyos_read_counselling_record',{...actor,p_kind:kind,p_id:id})
      : await scope.admin.rpc('academyos_read_counselling_dashboard',{...actor,p_view:view,p_page:page});
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,action,studentId,sessionOn,startsAt,revision,notes,followUpOn} = await counsellingBody(request);
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId)
    || typeof id !== 'string' || !workspaceIdPattern.test(id)) {
    return academicReply({error:'Choose a valid Counselling record.'},400);
  }

  let values: Record<string,unknown>;
  switch (action) {
    case 'schedule':
      if (!medicalRecordKey(studentId) || !counsellingDate(sessionOn) || !counsellingTime(startsAt)) {
        return academicReply({error:'Choose a student, date and time.'},400);
      }
      values = {studentId,sessionOn,startsAt};
      break;
    case 'accept_referral':
    case 'close_referral':
      values = {};
      break;
    case 'complete':
    case 'cancel':
    case 'finish_followup':
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision<1 || revision>2147483647
        || (action === 'complete' && (typeof notes !== 'string' || notes.length>3000
          || (followUpOn !== null && !counsellingDate(followUpOn))))) {
        return academicReply({error:'Check the session details and try again.'},400);
      }
      values = action === 'complete' ? {revision,notes,followUpOn} : {revision};
      break;
    default:
      return academicReply({error:'Choose a valid Counselling action.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_change_counselling_record',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_action:action,p_values:values,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
