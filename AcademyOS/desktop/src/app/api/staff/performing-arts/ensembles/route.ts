import type {NextRequest} from 'next/server';
import {cleanArtsText,ensembleActions,ensembleKinds,type EnsembleAction} from '@/features/arts/lib/performing-arts';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function ensembleError(error:unknown) {
  const {code,message}=(error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'That ensemble name or member is already in use.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the ensemble details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Ensembles are waiting for the school database update.'},503);
  return academicReply({error:'Ensembles could not be reached. Try again shortly.'},503);
}

function uuid(value:unknown):value is string {
  return typeof value==='string' && workspaceIdPattern.test(value);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view') ?? 'ensembles';
  const page=Number(params.get('page') ?? '0');
  const query=cleanArtsText(params.get('q') ?? '',100,0);
  const campus=params.get('campus');
  const ensemble=params.get('ensemble');
  const activeOnly=params.get('active')==='1';
  if (!uuid(workspaceId) || !['ensembles','roster','students'].includes(view) || query===undefined ||
      (view!=='ensembles' && !uuid(ensemble)) || (campus!==null && !cleanArtsText(campus,64)) ||
      !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid ensemble view.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_arts_ensembles',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_view:view,p_ensemble:ensemble,
      p_campus:campus,p_query:query,p_page:page,p_active_only:activeOnly,
    });
    return error?ensembleError(error):academicReply(data);
  } catch (error) {
    return ensembleError(error);
  }
}

function actionValues(action:EnsembleAction,body:Record<string,unknown>) {
  if (action==='create' || action==='edit') {
    const name=cleanArtsText(body.name,80)?.replace(/\s+/g,' ');
    const campusId=cleanArtsText(body.campusId,64);
    const {kind,active,revision}=body;
    if (!name || typeof kind!=='string' || !ensembleKinds.some(option=>option===kind) ||
        (action==='create' && !campusId) || (action==='edit' && (typeof active!=='boolean' ||
          typeof revision!=='number' || !Number.isInteger(revision) || revision<1 || revision>=2147483647)))
      throw new Error('Enter an ensemble name, type, and valid campus or availability.');
    return {name,kind,campusId,active,revision};
  }
  const {ensembleId}=body;
  const studentId=cleanArtsText(body.studentId,64);
  if (!uuid(ensembleId) || (action==='add_member' && !studentId)) throw new Error('Choose a student and ensemble.');
  return {ensembleId,studentId};
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body ?? {};
  if (!uuid(workspaceId) || !uuid(id) || !ensembleActions.includes(action))
    return academicReply({error:'Choose a valid ensemble action.'},400);
  try {
    const scope=await academicScope(workspaceId,'performing_arts');
    if (scope.failure) return scope.failure;
    let values;
    try { values=actionValues(action,body); }
    catch (error) { return academicReply({error:error instanceof Error?error.message:'Check the ensemble details.'},400); }
    const {error}=await scope.admin.rpc('academyos_write_arts_ensemble',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_values:values,
    });
    return error?ensembleError(error):academicReply({saved:true});
  } catch (error) {
    return ensembleError(error);
  }
}
