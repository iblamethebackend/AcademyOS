import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {payrollMonthValid} from '@/features/hr/lib/hr-payroll';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const campusId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=64
  &&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);

function reviewError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:message||'You cannot review this payroll.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'&&message)return academicReply({error:message},400);
  if(familyStorageMissing(error))return academicReply({error:'Payroll approvals are waiting for the school database update.'},503);
  return academicReply({error:'Payroll approvals could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),status=params.get('status')??'submitted';
  const campus=params.get('campus'),month=params.get('month'),page=Number(params.get('page')??0);
  if(!uuid(workspaceId)||(status!=='submitted'&&status!=='approved')
    ||((campus!==null||month!==null)&&(!campusId(campus)||!payrollMonthValid(month)))
    ||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid payroll approval view.'},400);
  try{
    const scope=await academicScope(workspaceId,'director');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_payroll_approvals',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_status:status,p_campus:campus,p_period:month?month+'-01':null,p_page:page,
    });
    return error?reviewError(error):academicReply(data);
  }catch(error){return reviewError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,month,action,revision,note}=await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!campusId(campus)||!payrollMonthValid(month)
    ||(action!=='submit'&&action!=='approve'&&action!=='return')||!Number.isInteger(revision)||revision<1||revision>=2147483647
    ||(action==='return'?(typeof note!=='string'||!note.trim()||note.length>500||note.includes('\u0000')):note!==undefined))
    return academicReply({error:'Check the payroll action and return reason.'},400);

  try{
    const audience=action==='submit'?'hr':'director';
    const scope=await academicScope(workspaceId,audience);
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_review_hr_payroll',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_audience:audience,p_campus:campus,p_period:month+'-01',p_today:academicToday(scope.state),
      p_action:action,p_expected:revision,p_note:action==='return'?note.trim():'',
    });
    return error?reviewError(error):academicReply({saved:true});
  }catch(error){return reviewError(error)}
}
