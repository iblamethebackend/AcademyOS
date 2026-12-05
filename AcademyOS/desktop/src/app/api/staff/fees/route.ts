import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {feeMethods,feePage,parsePaise} from '@/features/finance/lib/fees';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {feeError} from '@/features/finance/server/fee-response';
import {addTestCheckoutStatus,razorpayTestSettings} from '@/features/finance/server/razorpay-test';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const director = params.get('view')==='director';
  const studentId = params.get('studentId');
  const page = feePage(params);
  if (!workspaceIdPattern.test(workspaceId) || page===null || (studentId!==null && (!studentId || studentId.length>64)))
    return academicReply({error:'Choose a valid school and student.'},400);
  try {
    const scope = await academicScope(workspaceId,director?'director':'finance');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    const zone = academicTimezone(scope.state);
    const filters = {p_workspace:workspaceId,p_today:today,p_zone:zone};
    if (director) {
      const {data,error} = await scope.admin.rpc('academyos_fee_totals',{...filters,p_student:null});
      if (error) throw error;
      return academicReply({totals:data?.[0]});
    }
    if (studentId===null) return academicReply({today,students:scope.state.students.map(({id,name,admissionNo,grade})=>({id,name,admissionNo,grade}))});
    if (!scope.state.students.some(student=>student.id===studentId)) return academicReply({error:'This student is not on the school roster.'},404);
    const {data,error} = await scope.admin.rpc('academyos_fee_statement',{...filters,p_student:studentId,p_page:page,p_staff:true});
    if (error) throw error;
    return academicReply(razorpayTestSettings()?.workspace===workspaceId ? await addTestCheckoutStatus(data,true) : data);
  } catch (error) {
    return feeError(error);
  }
}

function text(value:unknown,min:number,max:number) {
  const clean = typeof value==='string' ? value.trim() : '';
  return clean.length>=min && clean.length<=max && !clean.includes('\0') ? clean : null;
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,id,action,details} = body ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      !['charge','receipt','reverse'].includes(action) || !details)
    return academicReply({error:'Choose a valid fee action.'},400);
  let values:Record<string,unknown>;
  if (action==='charge') {
    const title = text(details.title,3,120);
    const studentId = text(details.studentId,1,64);
    const amount = parsePaise(details.amount);
    if (!studentId || !title || !amount || !validTaskDate(details.dueOn) || details.dueOn<'0001-01-01')
      return academicReply({error:'Choose a student, description, positive amount and due date.'},400);
    values = {title,studentId,amount,dueOn:details.dueOn};
  } else {
    const chargeId = details.chargeId;
    if (typeof chargeId!=='string' || !workspaceIdPattern.test(chargeId)) return academicReply({error:'Choose a fee charge.'},400);
    if (action==='receipt') {
      const {method} = details;
      const reference = text(details.reference,method==='cash'?0:3,100);
      const amount = parsePaise(details.amount);
      if (typeof method!=='string' || !Object.hasOwn(feeMethods,method) || !amount || reference===null)
        return academicReply({error:'Enter an amount, a payment method, and the external reference for bank or UPI payments.'},400);
      values = {chargeId,amount,method,reference};
    } else {
      const reason = text(details.reason,5,300);
      if (!reason) return academicReply({error:'Enter a reason for reversing the receipt.'},400);
      values = {chargeId,reason};
    }
  }
  try {
    const scope = await academicScope(workspaceId,'finance');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_write_fee',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_id:id,p_action:action,p_details:values,
    });
    return error ? feeError(error) : academicReply({saved:true});
  } catch (error) {
    return feeError(error);
  }
}
