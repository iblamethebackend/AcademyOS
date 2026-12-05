import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {payrollMonthValid} from '@/features/hr/lib/hr-payroll';
import type {PayslipPage} from '@/features/hr/lib/hr-payslips';
import {buildPayslipPdf} from '@/features/hr/server/hr-payslip-pdf';
import {academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export const runtime='nodejs';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const month=params.get('month');
  const page=Number(params.get('page')??0);
  if(!workspaceId||!workspaceIdPattern.test(workspaceId)||(month!==null&&!payrollMonthValid(month))
    ||!Number.isInteger(page)||page<0||page>10000||(month!==null&&page!==0))
    return academicReply({error:'Choose a valid payslip period.'},400);

  try {
    const scope=await academicScope(workspaceId,'staff');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_hr_payslips',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_period:month?month+'-01':null,p_page:page,
    });
    if(error) {
      if(familyStorageMissing(error))
        return academicReply({error:'Payslips are waiting for the school database update.'},503);
      throw error;
    }
    if(!data)return academicReply({error:'Your school settings changed. Refresh and try again.'},409);

    const result=data as Omit<PayslipPage,'timeZone'>;
    const timeZone=academicTimezone(scope.state);
    if(!month)return academicReply({...result,timeZone});
    const slip=result.payslips[0];
    if(!slip)return academicReply({error:'No approved payslip is available for this month.'},404);

    const pdf=await buildPayslipPdf(slip,timeZone);
    return new Response(pdf,{headers:{
      'Content-Type':'application/pdf',
      'Content-Disposition':`attachment; filename="payslip-${month}.pdf"`,
      'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff',
    }});
  } catch {
    return academicReply({error:'Payslips could not be reached. Try again shortly.'},503);
  }
}
