import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {hostelIncidentViews,maxHostelIncidentBoarders} from '@/features/hostel/lib/hostel-incidents';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const schoolDate=(value:unknown):value is string=>validTaskDate(value) && !value.startsWith('0000-');

function textValue(value:unknown,max:number,multiline=false) {
  if (typeof value!=='string') return undefined;
  const text=value.replace(/\r\n?/g,'\n').trim();
  const invalid=multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return text && text.length<=max && !invalid.test(text)?text:undefined;
}

function validSchoolTime(value:unknown):value is string {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
    && schoolDate(value.slice(0,10));
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose an incident at an assigned campus.'},403);
  if (code==='40001' || code==='23505') return academicReply({error:message||'This incident changed. Refresh and try again.'},409);
  if (code==='22023') return academicReply({error:message||'Check the incident details.'},400);
  if (code==='22008' || code==='22007' || code==='22P02' || code==='23502' || code==='23514')
    return academicReply({error:'Check the dates and details before saving.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Incident reporting will be available after the database update.'},503);
  return academicReply({error:'The hostel incident register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),id=params.get('id');
  const view=params.get('view')??'all',page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || (campus!==null && !textValue(campus,64)) || (id!==null && !uuid(id))
    || !Object.hasOwn(hostelIncidentViews,view) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid hostel incident view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hostel_incidents',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_incident:id,p_view:view,p_page:page,p_timezone:academicTimezone(scope.state),
    });
    return error?failure(error):academicReply(data);
  } catch (caught) {return failure(caught)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,incidentId,action}=body??{};
  if (!uuid(workspaceId) || !uuid(id) || !['report','add_followup','complete_followup'].includes(action)
    || (action!=='report' && !uuid(incidentId)))
    return academicReply({error:'Choose a valid hostel incident action.'},400);

  let values:Record<string,string|string[]>;
  if (action==='report') {
    const {assignmentIds,occurredAt}=body;
    const campusId=textValue(body.campusId,64),title=textValue(body.title,120),details=textValue(body.details,2000,true);
    if (!campusId || !title || !details || !validSchoolTime(occurredAt) || !Array.isArray(assignmentIds)
      || !assignmentIds.length || assignmentIds.length>maxHostelIncidentBoarders
      || !assignmentIds.every(uuid) || new Set(assignmentIds).size!==assignmentIds.length)
      return academicReply({error:'Choose the boarders and enter the incident time, title and details.'},400);
    values={campusId,title,details,occurredAt,assignmentIds};
  } else if (action==='add_followup') {
    const task=textValue(body.task,500,true),dueOn=body.dueOn;
    if (!task || !schoolDate(dueOn)) return academicReply({error:'Enter the follow-up task and due date.'},400);
    values={task,dueOn};
  } else {
    const outcome=textValue(body.outcome,1000,true);
    if (!outcome) return academicReply({error:'Enter a completion note.'},400);
    values={outcome};
  }

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hostel_incident',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_incident:action==='report'?null:incidentId,
      p_timezone:academicTimezone(scope.state),p_values:values,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (caught) {return failure(caught)}
}
