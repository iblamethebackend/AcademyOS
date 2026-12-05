import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {safetyActions,safetyKinds,safetyOutcomes,safetyViews,type SafetyAction} from '@/features/facilities/lib/facilities-safety';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
function field(value:unknown,limit:number,multiline=false) {
  if (typeof value!=='string') return undefined;
  const text=value.trim();
  const controls=multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return text&&text.length<=limit&&!controls.test(text)?text:undefined;
}

function auditError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='40001'&&message) return academicReply({error:message},409);
  if (code==='42501') return academicReply({error:'This safety audit belongs to an unassigned campus.'},403);
  if (code==='23505') return academicReply({error:'This safety audit already exists. Reload the list.'},409);
  if (code==='22023'&&message) return academicReply({error:message},400);
  if (['22007','22008','23502','23514'].includes(code??'')) return academicReply({error:'Check the audit details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Safety audits are waiting for the school database update.'},503);
  return academicReply({error:'Safety audits could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'schedule';
  const campus=params.get('campus');
  const page=Number(params.get('page')??0);
  if (!uuid(workspaceId)||(!Object.hasOwn(safetyViews,view)&&view!=='summary')
    ||(campus!==null&&!field(campus,64))||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid safety audit view.'},400);

  try {
    const scope=await academicScope(workspaceId,view==='summary'?'director':'facilities');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_safety_audits',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:view==='summary'?null:scope.memberId,
      p_view:view,p_campus:campus,p_page:page,p_today:academicToday(scope.state),
    });
    return error?auditError(error):academicReply(data);
  } catch(error) {return auditError(error)}
}

function writeValues(action:SafetyAction,body:Record<string,unknown>) {
  if (action==='schedule') {
    const campusId=field(body.campusId,64);
    const location=field(body.location,120);
    const {kind,dueOn}=body;
    if (!campusId||!location||typeof kind!=='string'||!Object.hasOwn(safetyKinds,kind)||!validTaskDate(dueOn))
      throw new Error('Choose a campus, audit type, location, and due date.');
    return {campusId,location,kind,dueOn};
  }

  const {revision}=body;
  if (typeof revision!=='number'||!Number.isInteger(revision)||revision<1||revision>=2147483647)
    throw new Error('Reload this safety audit before saving.');
  if (action==='reschedule') {
    if (!validTaskDate(body.dueOn)) throw new Error('Choose a due date.');
    return {revision,dueOn:body.dueOn};
  }
  if (action==='cancel'||action==='resolve') {
    const note=field(body.note,action==='cancel'?300:400,true);
    if (!note) throw new Error(action==='cancel'?'Enter a reason for cancelling.':'Enter a note about how the issue was fixed.');
    if (action==='cancel') return {revision,note};
    const checkId=field(body.checkId,32);
    if (!checkId) throw new Error('Choose a corrective action to close.');
    return {revision,note,checkId};
  }

  if (!Array.isArray(body.checks)||body.checks.length!==3)
    throw new Error('Record a result for each checklist item.');
  const checks=body.checks.map((entry:unknown)=>{
    if (!entry||typeof entry!=='object') throw new Error('Choose a valid checklist result.');
    const value=entry as Record<string,unknown>;
    const checkId=field(value.checkId,32);
    const {outcome}=value;
    if (!checkId||typeof outcome!=='string'||!Object.hasOwn(safetyOutcomes,outcome))
      throw new Error('Choose a valid checklist result.');
    if (outcome!=='issue') return {checkId,outcome};
    const finding=field(value.finding,400,true),correctiveAction=field(value.action,400,true);
    if (!finding||!correctiveAction||!validTaskDate(value.dueOn))
      throw new Error('For each issue, enter what you found, the corrective action, and its due date.');
    return {checkId,outcome,finding,action:correctiveAction,dueOn:value.dueOn};
  });
  if (new Set(checks.map(check=>check.checkId)).size!==checks.length)
    throw new Error('Enter only one result for each checklist item.');
  return {revision,checks};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  const selected=safetyActions.find(option=>option===action);
  if (!uuid(workspaceId)||!uuid(id)||!selected) return academicReply({error:'Choose a valid safety audit action.'},400);

  try {
    const scope=await academicScope(workspaceId,'facilities');
    if (scope.failure) return scope.failure;
    let values;
    try {values=writeValues(selected,body)}
    catch(error) {return academicReply({error:error instanceof Error?error.message:'Check the safety audit details.'},400)}
    const {error}=await scope.admin.rpc('academyos_write_safety_audit',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:selected,p_id:id,p_values:values,p_today:academicToday(scope.state),
    });
    return error?auditError(error):academicReply({saved:true});
  } catch(error) {return auditError(error)}
}
