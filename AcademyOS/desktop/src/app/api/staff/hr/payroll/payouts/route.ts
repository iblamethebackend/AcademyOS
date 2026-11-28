import type {NextRequest} from 'next/server';
import {academicToday} from '@/lib/academic-timetable';
import {payrollIdentifier,payrollMonthValid,payoutReference} from '@/lib/hr-payroll';
import {isSameOrigin} from '@/lib/request-origin';
import {validTaskDate} from '@/lib/staff-tasks';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

function payoutError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'Choose one of your assigned campuses.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'&&message)return academicReply({error:message},400);
  if(familyStorageMissing(error))return academicReply({error:'Payout tracking is waiting for the school database update.'},503);
  return academicReply({error:'The payout could not be recorded. Try again shortly.'},503);
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,month,staff,paidOn,reference}=await request.json().catch(()=>null)??{};
  const paymentReference=payoutReference(reference);
  if(typeof workspaceId!=='string'||!workspaceIdPattern.test(workspaceId)||!payrollIdentifier(campus)
    ||!payrollMonthValid(month)||!payrollIdentifier(staff)||!validTaskDate(paidOn)||paidOn.startsWith('0000')||!paymentReference)
    return academicReply({error:'Enter a valid payment date and reference.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure)return scope.failure;
    const today=academicToday(scope.state);
    if(paidOn>today)return academicReply({error:'The payment date must be today or earlier.'},400);
    const {error}=await scope.admin.rpc('academyos_record_hr_payroll_payout',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_period:month+'-01',p_today:today,p_staff:staff,p_paid_on:paidOn,p_reference:paymentReference,
    });
    return error?payoutError(error):academicReply({saved:true});
  } catch(error) {return payoutError(error)}
}
