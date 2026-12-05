import type {NextRequest} from 'next/server';
import {parentSummaryLimits} from '@/features/counselling/lib/counselling-parent-summaries';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {counsellingBody,counsellingError} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid = (value:unknown):value is string => typeof value==='string' && workspaceIdPattern.test(value);

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const studentId = params.get('studentId');
  const id = params.get('id');
  const page = medicalPage(params.get('page'));
  if (!uuid(workspaceId) || page===null || (id!==null && (!uuid(id) || page!==0 || studentId!==null))
    || (studentId!==null && (!medicalRecordKey(studentId) || page!==0))) {
    return academicReply({error:'Choose a valid parent summary view.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const actor = {p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId};
    const {data,error} = studentId!==null
      ? await scope.admin.rpc('academyos_list_counselling_summary_recipients',{...actor,p_student:studentId})
      : await scope.admin.rpc('academyos_read_staff_parent_summaries',{...actor,p_id:id,p_page:page});
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,action,id,studentId,title,body,recipients} = await counsellingBody(request);
  if (!uuid(workspaceId) || !uuid(id) || (action!=='share' && action!=='withdraw')) {
    return academicReply({error:'Choose a valid parent summary action.'},400);
  }
  if (action==='share' && (!medicalRecordKey(studentId) || typeof title!=='string' || !title.trim()
    || title.trim().length>parentSummaryLimits.title || typeof body!=='string' || !body.trim()
    || body.trim().length>parentSummaryLimits.body || !Array.isArray(recipients) || !recipients.length
    || recipients.length>parentSummaryLimits.recipients || !recipients.every(uuid))) {
    return academicReply({error:'Enter a title and summary, and choose at least one linked parent.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const share = action==='share';
    const {error} = await scope.admin.rpc('academyos_change_parent_summary',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_action:action,p_id:id,
      p_student:share?studentId:null,p_title:share?title:null,p_body:share?body:null,p_links:share?recipients:null,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
