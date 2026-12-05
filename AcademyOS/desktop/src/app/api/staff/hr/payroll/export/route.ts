import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {payrollCsvFilename,payrollIdentifier,payrollMonthValid} from '@/features/hr/lib/hr-payroll';
import {formatPayrollCsv,type PayrollExport} from '@/features/hr/server/hr-payroll-export';
import {academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

function exportError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'Choose one of your assigned campuses.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023'&&message)return academicReply({error:message},400);
  if(familyStorageMissing(error))return academicReply({error:'Payroll export is waiting for the school database update.'},503);
  return academicReply({error:'Payroll could not be exported. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),month=params.get('month');
  if(!workspaceId||!workspaceIdPattern.test(workspaceId)||!payrollIdentifier(campus)||!payrollMonthValid(month))
    return academicReply({error:'Choose a campus and payroll month to export.'},400);

  try {
    const scope=await academicScope(workspaceId,'hr');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_export_hr_payroll',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_campus:campus,p_period:month+'-01',p_today:academicToday(scope.state),
    });
    if(error)return exportError(error);
    if(!data)return exportError(null);

    return new Response(formatPayrollCsv(month,data as PayrollExport),{headers:{
      'Content-Type':'text/csv; charset=utf-8',
      'Content-Disposition':`attachment; filename="${payrollCsvFilename(campus,month)}"`,
      'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff',
    }});
  } catch(error) {return exportError(error)}
}
