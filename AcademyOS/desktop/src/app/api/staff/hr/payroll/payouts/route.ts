import type {NextRequest} from 'next/server';
import {academicTimezone,academicToday} from '@/features/academics/lib/academic-timetable';
import {payrollIdentifier,payrollMonthValid,payoutReason,payoutReference} from '@/features/hr/lib/hr-payroll';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function payoutSelection(workspaceId:unknown,campus:unknown,month:unknown,staff:unknown) {
  if(typeof workspaceId==='string'&&workspaceIdPattern.test(workspaceId)&&payrollIdentifier(campus)
    &&payrollMonthValid(month)&&payrollIdentifier(staff)) {
    return {workspaceId,campus,period:month+'-01',staff};
  }
}

function payoutError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'Choose one of your assigned campuses.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'&&message)return academicReply({error:message},400);
  if(familyStorageMissing(error))return academicReply({error:'Payout tracking is waiting for the school database update.'},503);
  return academicReply({error:'The payment details could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const selected=payoutSelection(params.get('workspaceId'),params.get('campus'),params.get('month'),params.get('staff'));
  if(!selected)return academicReply({error:'Choose a valid payroll entry.'},400);

  try {
    const scope=await academicScope(selected.workspaceId,'hr');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_payroll_payout_detail',{
      p_workspace:selected.workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_campus:selected.campus,p_period:selected.period,p_today:academicToday(scope.state),p_staff:selected.staff,
    });
    if(error||!data)return payoutError(error);
    return academicReply({...data,timeZone:academicTimezone(scope.state)});
  } catch(error) {return payoutError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,month,staff,paidOn,reference,action,revision,reason}=await request.json().catch(()=>null)??{};
  const selected=payoutSelection(workspaceId,campus,month,staff);
  const legacy=action===undefined&&revision===undefined;
  const operation=legacy?'record':action;
  const paymentReference=payoutReference(reference);
  const correctionReason=payoutReason(reason);
  if(!selected||(!legacy&&(!Number.isInteger(revision)||revision<0||revision>=2147483647))
    ||(operation!=='record'&&operation!=='correct'&&operation!=='undo'))
    return academicReply({error:'Choose a valid payroll entry and payment action.'},400);
  if(operation==='record'?reason!==undefined:!correctionReason)
    return academicReply({error:'Enter a reason for the payout correction.'},400);
  if(operation==='undo'?(paidOn!==undefined||reference!==undefined)
    :(!validTaskDate(paidOn)||paidOn.startsWith('0000')||!paymentReference))
    return academicReply({error:'Enter a valid payment date and reference.'},400);

  try {
    const scope=await academicScope(selected.workspaceId,'hr');
    if(scope.failure)return scope.failure;
    const today=academicToday(scope.state);
    if(operation!=='undo'&&paidOn>today)return academicReply({error:'The payment date must be today or earlier.'},400);
    const args={
      p_workspace:selected.workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:selected.campus,p_period:selected.period,p_today:today,p_staff:selected.staff,
      p_paid_on:operation==='undo'?null:paidOn,p_reference:paymentReference,
    };
    const {error}=legacy
      ?await scope.admin.rpc('academyos_record_hr_payroll_payout',args)
      :await scope.admin.rpc('academyos_change_hr_payroll_payout',{
        ...args,p_action:operation,p_expected:revision,p_reason:correctionReason,
      });
    return error?payoutError(error):academicReply({saved:true});
  } catch(error) {return payoutError(error)}
}
