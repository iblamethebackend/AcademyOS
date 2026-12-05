import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {backupOutcomes,outageFilters,type ItNetworkBackupPage} from '@/features/it/lib/it-network-backups';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const invalidDetails=()=>academicReply({error:'Check the status details. Use a date and time in the past.'},400);

function cleanText(value:unknown,max:number,multiline=false) {
  if (typeof value!=='string') return undefined;
  const trimmed=value.trim();
  const invalidCharacters=multiline?/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return trimmed.length>0 && trimmed.length<=max && !invalidCharacters.test(trimmed)?trimmed:undefined;
}

function validTimestamp(value:unknown):value is string {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || value.startsWith('0000-')) return false;
  const timestamp=new Date(value);
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString()===value;
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'You can only manage status at your assigned campuses.'},403);
  if (code==='40001') return academicReply({error:message||'The record changed. Refresh and try again.'},409);
  if (code==='23505') return academicReply({error:'This record already exists. Refresh the register.'},409);
  if (code==='22023' || code==='23502' || code==='23514') return invalidDetails();
  if (familyStorageMissing(error)) return academicReply({error:'Network and backups are waiting for the school database update.'},503);
  return academicReply({error:'Network and backup status could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),job=params.get('job');
  const view=params.get('view')??'outages',filter=params.get('filter')??'open',page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || (campus!==null && !cleanText(campus,64)) ||
    !['outages','backups','runs'].includes(view) || !Object.hasOwn(outageFilters,filter) ||
    (view==='runs'?!uuid(job):job!==null) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid status view.'},400);

  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_it_network_backups',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_view:view,p_filter:filter,p_job:job,p_page:page,
    });
    return error?failure(error):academicReply({...data as Omit<ItNetworkBackupPage,'timezone'>,timezone:academicTimezone(scope.state)});
  } catch (error) {return failure(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action}=body??{};
  if (!uuid(workspaceId) || !uuid(id)) return invalidDetails();

  let campus:string|null=null;
  if (action==='report' || action==='add_job') {
    campus=cleanText(body.campusId,64)??null;
    if (!campus) return invalidDetails();
  }

  let values:Record<string,unknown>;
  switch (action) {
    case 'report': {
      const service=cleanText(body.service,120),summary=cleanText(body.summary,500,true);
      const actualAt=body.actualAt??null;
      if (!service || !summary || (actualAt!==null && !validTimestamp(actualAt))) return invalidDetails();
      values={service,summary,actualAt};
      break;
    }
    case 'restore': {
      const resolution=cleanText(body.resolution,500,true);
      if (!resolution) return invalidDetails();
      values={resolution};
      break;
    }
    case 'add_job':
    case 'edit_job': {
      const name=cleanText(body.name,120);
      const {intervalHours,expectedRevision}=body;
      if (!name || !Number.isInteger(intervalHours) || intervalHours<1 || intervalHours>8760 ||
        (action==='edit_job' && (!Number.isInteger(expectedRevision) || expectedRevision<1 || expectedRevision>=2147483647)))
        return invalidDetails();
      values={name,intervalHours,expectedRevision:action==='edit_job'?expectedRevision:null};
      break;
    }
    case 'record_run': {
      const {jobId,outcome}=body;
      const actualAt=body.actualAt??null;
      const note=body.note==null || (typeof body.note==='string' && !body.note.trim())?null:cleanText(body.note,500,true);
      if (!uuid(jobId) || typeof outcome!=='string' || !Object.hasOwn(backupOutcomes,outcome) ||
        note===undefined || (actualAt!==null && !validTimestamp(actualAt))) return invalidDetails();
      values={jobId,outcome,note,actualAt};
      break;
    }
    default: return invalidDetails();
  }

  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_it_network_backups',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_campus:campus,p_values:values,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (error) {return failure(error)}
}
