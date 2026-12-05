import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {incidentKinds,incidentSeverities} from '@/features/transport/lib/transport-incidents';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const leadership=(value:unknown):value is 'director'|'principal'=>value==='director'||value==='principal';

function field(value:unknown,max:number,required:boolean,multiline=false) {
  if (typeof value!=='string') return undefined;
  const text=value.trim();
  const controls=multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return (!required||text.length>0)&&text.length<=max&&!controls.test(text)?text:undefined;
}

function incidentError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501'&&message) return academicReply({error:message},403);
  if (code==='40001'&&message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'This report already exists. Reload the incident log.'},409);
  if (code==='22023'&&message) return academicReply({error:message},400);
  if (code==='23514'||code==='23502') return academicReply({error:'Check the incident details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Incident reporting is waiting for the school database update.'},503);
  return academicReply({error:'Transport incidents could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),tripId=params.get('tripId');
  const view=params.get('view')??'trip',audience=params.get('audience')??'transport';
  const filter=params.get('filter')??'outstanding',page=Number(params.get('page')??0);
  const allowedView=view==='trip'?audience==='transport'&&uuid(tripId)
    :(view==='inbox'||view==='banner')&&leadership(audience)&&tripId===null;
  if (!uuid(workspaceId)||!allowedView||!['outstanding','all'].includes(filter)||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid incident view.'},400);
  try {
    const scope=await academicScope(workspaceId,leadership(audience)?audience:'transport');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_transport_incidents',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_audience:audience,p_view:view,p_trip:tripId,p_filter:filter,p_page:page,
    });
    return error?incidentError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch(error) {return incidentError(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  if (!uuid(workspaceId)||!uuid(id)||(action!=='report'&&action!=='acknowledge'))
    return academicReply({error:'Choose a valid incident action.'},400);
  const audience=action==='report'?'transport':body.audience;
  if (action==='acknowledge'&&!leadership(audience)) return academicReply({error:'Choose a valid leadership role.'},400);

  let tripId:string|null=null;
  let values={};
  if (action==='report') {
    const title=field(body.title,100,true),details=field(body.details,1200,true,true);
    const location=field(body.location??'',160,false);
    const {kind,severity}=body;
    if (!uuid(body.tripId)||!title||!details||location===undefined||typeof kind!=='string'||!Object.hasOwn(incidentKinds,kind)
      ||typeof severity!=='string'||!Object.hasOwn(incidentSeverities,severity))
      return academicReply({error:'Choose a type and urgency and enter a title and description.'},400);
    tripId=body.tripId;
    values={title,details,location,kind,severity};
  }
  try {
    const scope=await academicScope(workspaceId,leadership(audience)?audience:'transport');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_transport_incident',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_audience:audience,p_action:action,p_id:id,p_trip:tripId,p_values:values,
    });
    return error?incidentError(error):academicReply({saved:true});
  } catch(error) {return incidentError(error)}
}
