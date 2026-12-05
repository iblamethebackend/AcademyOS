import type {NextRequest} from 'next/server';
import {counsellorRole} from '@/features/counselling/lib/counselling';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {breakGlassLimits,safeguardingDetailsLimit,safeguardingLeadRole,safeguardingUrgencies} from '@/features/counselling/lib/safeguarding';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {counsellingBody,counsellingError} from '@/features/counselling/server/counselling';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const audience = params.get('audience');
  const view = params.get('view') ?? 'inbox';
  const id = params.get('id');
  const studentId = params.get('studentId');
  const page = medicalPage(params.get('page'));
  const inbox = view==='inbox' && id===null && studentId===null;
  const counsellorDetail = view==='detail' && id!==null && workspaceIdPattern.test(id) && studentId===null;
  const leadChoices = view==='leads' && medicalRecordKey(studentId) && id===null;
  if (!workspaceId || !workspaceIdPattern.test(workspaceId) || page===null ||
    (audience!=='counsellor' && audience!=='lead') ||
    !(inbox || (audience==='counsellor' && page===0 && (counsellorDetail || leadChoices)))) {
    return academicReply({error:'Choose a valid safeguarding view.'},400);
  }

  try {
    const role = audience==='lead'?safeguardingLeadRole:counsellorRole;
    const scope = await academicScope(workspaceId,audience==='lead'?'safeguarding':'counsellor');
    if (scope.failure) return scope.failure;
    const actor = {p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId};
    const {data,error} = view==='leads'
      ? await scope.admin.rpc('academyos_list_safeguarding_leads',{...actor,p_student:studentId})
      : view==='detail'
        ? await scope.admin.rpc('academyos_read_safeguarding',{...actor,p_role:role,p_id:id,p_reason:null})
        : await scope.admin.rpc('academyos_list_safeguarding',{...actor,p_role:role,p_page:page});
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,action,reason,studentId,leadId,urgency,details} = await counsellingBody(request);
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
    typeof id!=='string' || !workspaceIdPattern.test(id) ||
    (action!=='escalate' && action!=='break_glass' && action!=='acknowledge' && action!=='resolve')) {
    return academicReply({error:'Choose a valid safeguarding action.'},400);
  }
  if (action==='escalate' && (!medicalRecordKey(studentId) || !medicalRecordKey(leadId) ||
    typeof urgency!=='string' || !Object.hasOwn(safeguardingUrgencies,urgency) ||
    typeof details!=='string' || details.trim().length<1 || details.trim().length>safeguardingDetailsLimit)) {
    return academicReply({error:'Choose a student, lead and urgency, and enter the details needed for the escalation.'},400);
  }
  if (action==='break_glass' && (typeof reason!=='string' ||
    reason.trim().length<breakGlassLimits.min || reason.trim().length>breakGlassLimits.max)) {
    return academicReply({error:'Enter an access reason of 15 to 500 characters.'},400);
  }
  try {
    const counsellor = action==='escalate';
    const scope = await academicScope(workspaceId,counsellor?'counsellor':'safeguarding');
    if (scope.failure) return scope.failure;
    const actor = {
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_role:counsellor?counsellorRole:safeguardingLeadRole,p_id:id,
    };
    if (action==='break_glass') {
      const {data,error} = await scope.admin.rpc('academyos_read_safeguarding',{...actor,p_reason:reason});
      return error ? counsellingError(error) : academicReply(data);
    }
    const {error} = await scope.admin.rpc('academyos_change_safeguarding',{
      ...actor,p_action:action,p_student:counsellor?studentId:null,p_lead:counsellor?leadId:null,
      p_urgency:counsellor?urgency:null,p_details:counsellor?details:null,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
