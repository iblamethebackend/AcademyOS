import type {NextRequest} from 'next/server';
import {hostelBedFilters} from '@/features/hostel/lib/hostel';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);
const clean=(value:string)=>!/[\u0000-\u001f\u007f]/.test(value);
function textValue(value:unknown,max:number) {
  if (typeof value!=='string') return undefined;
  const text=value.trim();
  return text && text.length<=max && clean(text)?text:undefined;
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'Choose a hostel room at an assigned campus.'},403);
  if (code==='40001' || code==='23505') return academicReply({error:message||'This bed or room changed. Refresh the register.'},409);
  if (code==='22023') return academicReply({error:message||'Check the hostel details.'},400);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the hostel details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'The hostel register will be available after the database update.'},503);
  return academicReply({error:'The hostel register could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),roomId=params.get('roomId');
  const view=params.get('view')??'rooms',filter=params.get('filter')??'all';
  const query=(params.get('q')??'').trim(),page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || !['rooms','beds','students'].includes(view) ||
    (view==='rooms'?roomId!==null:!uuid(roomId)) || (campus!==null && !textValue(campus,64)) ||
    !Object.hasOwn(hostelBedFilters,filter) || query.length>100 || !clean(query) ||
    !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid hostel register view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hostel_register',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_room:roomId,p_view:view,p_filter:filter,p_query:query,p_page:page,
    });
    return error?failure(error):academicReply(data);
  } catch (caught) {return failure(caught)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,action,roomId,bedId}=body??{};
  if (!uuid(workspaceId) || !uuid(id) || !['add_room','add_bed','assign','release'].includes(action) ||
    (action!=='add_room' && !uuid(roomId)) || ((action==='assign'||action==='release') && !uuid(bedId)))
    return academicReply({error:'Choose a valid hostel register action.'},400);

  let values:Record<string,string>={};
  if (action==='add_room') {
    const name=textValue(body.name,80),campusId=textValue(body.campusId,64);
    if (!name || !campusId) return academicReply({error:'Enter a room name and choose a campus.'},400);
    values={name,campusId};
  } else if (action==='add_bed') {
    const label=textValue(body.label,48);
    if (!label) return academicReply({error:'Enter a bed label.'},400);
    values={label};
  } else if (action==='assign') {
    const studentId=textValue(body.studentId,64);
    if (!studentId) return academicReply({error:'Choose an enrolled student.'},400);
    values={studentId};
  }

  try {
    const scope=await academicScope(workspaceId,'hostel');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hostel_register',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_action:action,p_id:id,p_room:action==='add_room'?null:roomId,p_bed:action==='assign'||action==='release'?bedId:null,
      p_values:values,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (caught) {return failure(caught)}
}
