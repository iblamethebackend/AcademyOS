import type {NextRequest} from 'next/server';
import {deviceStatuses,ticketPriorities,ticketStatuses} from '@/features/it/lib/school-it';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const isId = (value:unknown): value is string => typeof value==='string' && workspaceIdPattern.test(value);
const hasOption = (options:object,value:unknown): value is string => typeof value==='string' && Object.hasOwn(options,value);

function field(value:unknown,max:number,label:string,options:{optional?:boolean;multiline?:boolean}={}) {
  const clean=typeof value==='string'?value.trim():'';
  if (!clean && options.optional && (value==null || typeof value==='string')) return null;
  const controls=options.multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  if (!clean || clean.length>max || controls.test(clean)) throw new Error('Check the '+label+'.');
  return clean;
}

function itError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'You can only manage IT records at your assigned campuses.'},403);
  if (code==='40001') return academicReply({error:message||'The record changed. Refresh and try again.'},409);
  if (code==='22023') return academicReply({error:message||'Check the IT record details.'},400);
  if (code==='23505') return academicReply({error:'That asset tag or record is already in use at this campus.'},409);
  if (code==='23502' || code==='23514') return academicReply({error:'Check the IT record details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The IT workspace is waiting for the school database update.'},503);
  return academicReply({error:'IT records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'tickets';
  const status=params.get('status')??(view==='devices'?'all':'active');
  const campus=params.get('campus');
  const query=params.get('q')?.trim()??'';
  const page=Number(params.get('page')??0);
  if (!isId(workspaceId) || view!=='tickets' && view!=='devices' ||
    (view==='devices' ? status!=='all' && !hasOption(deviceStatuses,status)
      : status!=='active' && status!=='all' && !hasOption(ticketStatuses,status)) ||
    campus!==null && (!campus.trim() || campus.length>64 || /[\u0000-\u001f\u007f]/.test(campus)) ||
    query.length>100 || /[\u0000-\u001f\u007f]/.test(query) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid IT view or filter.'},400);
  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_it_dashboard',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_status:status,p_query:query,p_page:page,
    });
    return error?itError(error):academicReply(data);
  } catch (error) {return itError(error)}
}

function valuesFor(kind:'ticket'|'device',body:Record<string,unknown>) {
  if (kind==='ticket') {
    const {status,priority}=body;
    if (!hasOption(ticketStatuses,status) || !hasOption(ticketPriorities,priority))
      throw new Error('Choose a ticket status and priority.');
    return {
      title:field(body.title,120,'ticket title'),
      description:field(body.description,1200,'issue description',{multiline:true}),
      status,priority,assigneeId:field(body.assigneeId,64,'assignee',{optional:true}),
      resolution:status==='resolved'?field(body.resolution,1200,'resolution notes',{multiline:true}):null,
    };
  }
  const {status}=body;
  if (!hasOption(deviceStatuses,status)) throw new Error('Choose a device status.');
  const warrantyUntil=field(body.warrantyUntil,10,'warranty date',{optional:true});
  if (warrantyUntil && (!validTaskDate(warrantyUntil) || warrantyUntil.startsWith('0000-'))) throw new Error('Choose a valid warranty date.');
  return {
    assetTag:field(body.assetTag,60,'asset ID'),name:field(body.name,120,'device name'),
    deviceType:field(body.deviceType,80,'device type'),serialNumber:field(body.serialNumber,100,'serial number',{optional:true}),
    location:field(body.location,120,'location'),warrantyUntil,status,
  };
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,kind,revision}=body??{};
  if (!isId(workspaceId) || !isId(id) || kind!=='ticket' && kind!=='device' ||
    revision!==undefined && (!Number.isInteger(revision) || revision<1 || revision>=2147483647))
    return academicReply({error:'Choose a valid IT record.'},400);
  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    let campus,values;
    try {
      campus=revision===undefined?field(body.campusId,64,'campus'):null;
      values=valuesFor(kind,body);
    } catch (error) {
      return academicReply({error:error instanceof Error?error.message:'Check the IT record details.'},400);
    }
    const {error}=await scope.admin.rpc(kind==='ticket'?'academyos_save_it_ticket':'academyos_save_it_device',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_campus:campus,p_expected:revision??null,p_values:values,
    });
    return error?itError(error):academicReply({saved:true});
  } catch (error) {return itError(error)}
}
