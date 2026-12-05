import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {payrollIdentifier,payrollMaxPaise,payrollMonthValid,payoutFilterValid} from '@/features/hr/lib/hr-payroll';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const amount=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=payrollMaxPaise;

function payrollError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a staff member and campus assigned to your payroll draft.'},403);
  if(code==='23505') return academicReply({error:'This staff member already has payroll amounts on another campus draft for this month.'},409);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(familyStorageMissing(error)) return academicReply({error:'Payroll drafts are waiting for the school database update.'},503);
  return academicReply({error:'Payroll drafts could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const campus=params.get('campus');
  const month=params.get('month');
  const query=(params.get('q')??'').trim();
  const page=Number(params.get('page')??0);
  const payoutStatus=params.get('payout')??'all';
  if(!uuid(workspaceId)||(campus!==null&&!payrollIdentifier(campus))||(month!==null&&!payrollMonthValid(month))
     ||!payoutFilterValid(payoutStatus)||query.length>100||query.includes('\u0000')||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid payroll view.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_payroll_payouts',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_campus:campus,
      p_period:month?month+'-01':null,p_today:academicToday(scope.state),p_query:query,p_page:page,p_payout_status:payoutStatus,
    });
    return error?payrollError(error):academicReply(data);
  } catch(error) {return payrollError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,month,action,staff,revision,grossPaise,extrasPaise,deductionsPaise}
    =await request.json().catch(()=>null)??{};
  if(!uuid(workspaceId)||!payrollIdentifier(campus)||!payrollMonthValid(month)
     ||(action!=='create'&&action!=='save'&&action!=='clear')
     ||(action!=='create'&&(!payrollIdentifier(staff)||!Number.isInteger(revision)||revision<0||revision>=2147483647))
     ||(action==='clear'&&revision===0)
     ||(action==='save'&&(!amount(grossPaise)||!amount(extrasPaise)||!amount(deductionsPaise)
       ||deductionsPaise>grossPaise+extrasPaise)))
    return academicReply({error:'Check the payroll month and amounts. Deductions must not exceed earnings.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_hr_payroll',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus,
      p_period:month+'-01',p_today:academicToday(scope.state),p_action:action,
      p_staff:action==='create'?null:staff,p_expected:action==='create'?null:revision,
      p_gross:action==='save'?grossPaise:null,p_extras:action==='save'?extrasPaise:0,p_deductions:action==='save'?deductionsPaise:0,
    });
    return error?payrollError(error):academicReply({saved:true});
  } catch(error) {return payrollError(error)}
}
