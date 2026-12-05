import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {complianceKinds,customStatuses,inspectionResults,inventoryConditions,isCustomTool,loanRecipients,maxStockQuantity} from '@/features/custom-department/lib/custom-department';
import {ticketPriorities,ticketStatuses} from '@/features/it/lib/school-it';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
function text(value:unknown,max:number,required=false){
  if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))return null;
  const clean=value.trim();
  return clean.length<=max&&(!required||clean.length>0)?clean:null;
}
function stockQuantity(value:unknown){
  return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=maxStockQuantity;
}

function dateValid(value:unknown){
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
    value>='1900-01-01'&&value<='2100-12-31'&&Number.isFinite(Date.parse(value))&&
    new Date(value).toISOString().slice(0,10)===value;
}
function failure(error:unknown){
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:message||'An active department and campus assignment is required.'},403);
  if(code==='40001'||code==='23P01')return academicReply({error:message||'This record changed. Refresh and try again.'},409);
  if(code==='22023')return academicReply({error:message||'Check the record details.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Custom department tools will be available after the database update.'
    :'Department records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest){
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const tool=params.get('tool'),query=text(params.get('query')??'',100);
  const complianceId=params.get('complianceHistory'),groupId=params.get('group');
  const rosterView=params.get('rosterView')??'members';
  const page=params.get('page')??'0';
  if(!uuid(workspaceId)||(campus!==null&&(!text(campus,64,true)||campus!==campus.trim()))||
    (tool!==null&&!isCustomTool(tool))||(complianceId!==null&&(!uuid(complianceId)||!campus))||
    (groupId!==null&&(!uuid(groupId)||!campus||complianceId!==null||(rosterView!=='members'&&rosterView!=='available')))||
    query===null||!/^\d{1,6}$/.test(page)||Number(page)>100000){
    return academicReply({error:'Choose a valid campus, tool and search.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const base={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_page:Number(page)};
    if(groupId){
      const {data,error}=await scope.admin.rpc('academyos_read_custom_department_group',{
        ...base,p_id:groupId,p_view:rosterView,p_query:query,
      });
      return error?failure(error):academicReply(data);
    }
    const {data,error}=complianceId
      ?await scope.admin.rpc('academyos_read_custom_department_compliance_history',{...base,p_id:complianceId})
      :await scope.admin.rpc('academyos_read_custom_department',{...base,p_tool:tool,p_query:query});
    return error?failure(error):academicReply(data);
  }catch(error){return failure(error)}
}

async function moveStock(body:Record<string,unknown>){
  const {workspaceId,campusId,action,id,itemId,recipientType,quantity,dueOn}=body;
  const issuing=action==='issue';
  const recipient=text(body.recipient,120,true);
  if(!uuid(workspaceId)||!uuid(id)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    (issuing&&(!uuid(itemId)||typeof recipientType!=='string'||!Object.hasOwn(loanRecipients,recipientType)||
      !recipient||typeof quantity!=='number'||!stockQuantity(quantity)||quantity===0||!dateValid(dueOn)))){
    return academicReply({error:'Check the stock item, recipient, quantity and due date.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_move_custom_department_stock',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_action:action,p_id:id,p_item:issuing?itemId:null,
      p_recipient_type:issuing?recipientType:null,p_recipient:issuing?recipient:null,
      p_quantity:issuing?quantity:null,p_due_on:issuing?dueOn:null,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

const bookingTime=(value:unknown):value is string=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);

async function changeBooking(body:Record<string,unknown>){
  const {workspaceId,campusId,action,id,resourceId,date,startsAt,endsAt}=body;
  const booking=action==='book';
  const title=text(body.title,120,true);
  if(!uuid(workspaceId)||!uuid(id)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    (booking&&(!uuid(resourceId)||!title||!dateValid(date)||!bookingTime(startsAt)||!bookingTime(endsAt)||startsAt>=endsAt))){
    return academicReply({error:'Choose a resource, booking title, date and valid start and end times.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_custom_department_booking',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_action:action,p_id:id,p_resource:booking?resourceId:null,p_title:booking?title:null,
      p_date:booking?date:null,p_starts_at:booking?startsAt:null,p_ends_at:booking?endsAt:null,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

async function changeCase(body:Record<string,unknown>){
  const {workspaceId,campusId,id,stageId,revision}=body;
  const adding=body.action==='add_case';
  const title=adding?text(body.title,120,true):null;
  const reference=adding?text(body.reference,80):null;
  if(!uuid(workspaceId)||!uuid(id)||!uuid(stageId)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    (adding?(!title||reference===null):(typeof revision!=='number'||!Number.isInteger(revision)||revision<1||revision>=2147483647))){
    return academicReply({error:'Check the case details and choose a valid stage.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_custom_department_case',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_stage:stageId,p_expected:adding?0:revision,p_title:title,p_reference:reference,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

async function saveTicket(body:Record<string,unknown>){
  const {workspaceId,campusId,id,revision,priority,status,assigneeId}=body;
  const title=text(body.title,120,true);
  const description=recordNotes(body.description);
  const resolution=status==='resolved'?recordNotes(body.resolution):null;
  if(!uuid(workspaceId)||!uuid(id)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    typeof revision!=='number'||!Number.isInteger(revision)||revision<0||revision>=2147483647||
    typeof priority!=='string'||!Object.hasOwn(ticketPriorities,priority)||
    typeof status!=='string'||!Object.hasOwn(ticketStatuses,status)||
    (assigneeId!==null&&(typeof assigneeId!=='string'||assigneeId!==text(assigneeId,64,true)))||
    !title||!description||(status==='resolved'&&(!revision||!resolution))){
    return academicReply({error:'Check the ticket details, priority, assignment and resolution.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_custom_department_ticket',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,p_title:title,p_description:description,p_priority:priority,
      p_status:status,p_assignee:assigneeId,p_resolution:resolution,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

function recordNotes(value:unknown){
  if(typeof value!=='string'||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))return null;
  const clean=value.trim();
  return clean.length<=1200?clean:null;
}

async function saveCompliance(body:Record<string,unknown>){
  const {workspaceId,campusId,id,revision,action,kind,dueOn,eventId,recordedOn,result}=body;
  const editing=action==='save_compliance';
  const title=editing?text(body.title,120,true):null;
  const reference=editing?text(body.reference,80):null;
  const notes=recordNotes(body.notes);
  if(!uuid(workspaceId)||!uuid(id)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    typeof revision!=='number'||!Number.isInteger(revision)||revision<0||revision>=2147483647||
    typeof kind!=='string'||!Object.hasOwn(complianceKinds,kind)||notes===null||
    (dueOn!==null&&!dateValid(dueOn))||
    (editing?(!title||reference===null||((!revision||kind==='expiry')&&dueOn===null)):
      (!revision||!uuid(eventId)||!dateValid(recordedOn)||
        (kind==='expiry'?(dueOn===null||result!==null):
          (typeof result!=='string'||!Object.hasOwn(inspectionResults,result)||(result!=='passed'&&dueOn===null)))))){
    return academicReply({error:'Check the compliance item, dates and result.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_custom_department_compliance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_expected:revision,p_kind:kind,p_title:title,p_reference:reference,p_notes:notes,
      p_due_on:dueOn,p_event_id:editing?null:eventId,p_recorded_on:editing?null:recordedOn,p_result:editing?null:result,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

async function changeGroup(body:Record<string,unknown>){
  const {workspaceId,campusId,id,revision,action,studentId}=body;
  const creating=action==='create_group';
  const title=creating?text(body.title,120,true):null;
  const notes=creating?recordNotes(body.notes??''):null;
  if(!uuid(workspaceId)||!uuid(id)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||
    (creating?(!title||notes===null):(
      typeof studentId!=='string'||studentId!==text(studentId,64,true)||
      typeof revision!=='number'||!Number.isInteger(revision)||revision<1||revision>=2147483647
    ))){
    return academicReply({error:'Check the group details and campus.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_custom_department_group',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_id:id,p_action:action,p_expected:creating?null:revision,
      p_title:title,p_notes:notes,p_student:creating?null:studentId,
    });
    if(error?.code==='23505')return academicReply({error:'A group with that name already exists at this campus.'},409);
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}

export async function POST(request:NextRequest){
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  if(body?.action==='issue'||body?.action==='return')return moveStock(body);
  if(body?.action==='book'||body?.action==='cancel_booking')return changeBooking(body);
  if(body?.action==='add_case'||body?.action==='move_case')return changeCase(body);
  if(body?.action==='save_ticket')return saveTicket(body);
  if(body?.action==='save_compliance'||body?.action==='record_compliance')return saveCompliance(body);
  if(body?.action==='create_group'||body?.action==='add_group_student'||body?.action==='remove_group_student')return changeGroup(body);
  const {workspaceId,campusId,tool,id,revision,status,notes,dueOn}=body??{};
  const title=text(body?.title,120,true),reference=text(body?.reference,80);
  if(!uuid(workspaceId)||typeof campusId!=='string'||campusId!==text(campusId,64,true)||!isCustomTool(tool)||tool==='loans'||tool==='bookings'||tool==='pipeline'||tool==='approvals'||tool==='tickets'||tool==='compliance'||tool==='roster'||
    !uuid(id)||!Number.isInteger(revision)||revision<0||revision>=2147483647||!title||reference===null||
    typeof status!=='string'||!Object.hasOwn(customStatuses[tool],status)||
    typeof notes!=='string'||notes.length>1200||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(notes)||
    (dueOn!==null&&(tool!=='requests'||!dateValid(dueOn)))){
    return academicReply({error:'Check the title, reference, status and due date.'},400);
  }
  const {quantity,minimumStock,condition}=body;
  if(tool==='inventory'&&(!stockQuantity(quantity)||!stockQuantity(minimumStock)||
    typeof condition!=='string'||!Object.hasOwn(inventoryConditions,condition))){
    return academicReply({error:'Enter whole, non-negative quantities and choose a condition.'},400);
  }
  try{
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const stock=tool==='inventory'?{p_quantity:quantity,p_minimum_stock:minimumStock,p_condition:condition}:{};
    const {error}=await scope.admin.rpc('academyos_save_custom_department_record',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campusId,p_tool:tool,p_id:id,p_expected:revision,p_title:title,p_reference:reference,
      p_notes:notes.trim(),p_status:status,p_due_on:dueOn,...stock,
    });
    return error?failure(error):academicReply({saved:true});
  }catch(error){return failure(error)}
}
