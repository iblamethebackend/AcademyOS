import type {NextRequest} from 'next/server';
import {academicScope,academicReply} from '@/server/tenancy/academic-scope';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {isSameOrigin} from '@/server/http/request-origin';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {approvalError} from '@/features/communications/server/approvals';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
function clean(value:unknown,max:number) {
 return typeof value==='string'&&value.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():undefined;
}
export async function GET(request:NextRequest) {
 const params=request.nextUrl.searchParams,workspaceId=params.get('workspaceId'),view=params.get('view'),page=Number(params.get('page')??0);
 if(!uuid(workspaceId)||!['facilities','principal','finance','director'].includes(view??'')||!Number.isInteger(page)||page<0||page>10000)
 return academicReply({error:'Choose a valid purchase view.'},400);
 try {
 const scope=await academicScope(workspaceId,view as 'facilities'|'principal'|'finance'|'director');
 if(scope.failure)return scope.failure;
 const {data,error}=await scope.admin.rpc('academyos_read_purchases',{p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_view:view,p_page:page});
 return error?approvalError(error):academicReply(data);
 }catch(error){return approvalError(error)}
}
export async function POST(request:NextRequest) {
 if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
 const body=await request.json().catch(()=>null);
 if(!body||!uuid(body.workspaceId)||!uuid(body.id)||!uuid(body.requestId)||!['request','principal_approve','principal_decline','approve','decline','order','receive'].includes(body.action))
 return academicReply({error:'Choose a valid purchase action.'},400);
 const {workspaceId,id,requestId,action}=body;
 let values:Record<string,unknown>;
 if(action==='request') {
 const supplier=clean(body.supplier,120),reason=clean(body.reason,300);
 if(!uuid(body.itemId)||!Number.isInteger(body.quantity)||body.quantity<1||body.quantity>1000000000||
 !Number.isSafeInteger(body.estimatedPaise)||body.estimatedPaise<0||body.estimatedPaise>100000000000||!supplier||!reason)
 return academicReply({error:'Enter the item, quantity, estimated total, supplier, and reason.'},400);
 values={itemId:body.itemId,quantity:body.quantity,estimatedPaise:body.estimatedPaise,supplier,reason};
 } else {
 const note=clean(body.note??'',160);
 if(!Number.isInteger(body.revision)||body.revision<1||body.revision>2147483646||note===undefined||(['decline','order'].includes(action)&&!note))
 return academicReply({error:'Enter the required reference or reason and reload if the record changed.'},400);
 values={revision:body.revision,note};
 }
 try {
 const role=action==='principal_approve'||action==='principal_decline'?'principal'
   :action==='approve'||action==='decline'?'finance':'facilities';
 const scope=await academicScope(workspaceId,role);if(scope.failure)return scope.failure;
 const {error}=await scope.admin.rpc('academyos_write_purchase',{p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
 p_actor:scope.userId,p_role:role,p_action:action,p_id:id,p_request:requestId,p_values:values,p_today:academicToday(scope.state)});
 return error?approvalError(error):academicReply({saved:true});
 }catch(error){return approvalError(error)}
}
