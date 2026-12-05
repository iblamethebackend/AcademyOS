import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {transportComplianceFilters} from '@/features/transport/lib/transport';
import {academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const campus=params.get('campus');
  const status=params.get('status')??'all';
  const page=Number(params.get('page')??0);
  if(!workspaceId||!workspaceIdPattern.test(workspaceId)||!Object.hasOwn(transportComplianceFilters,status)
    ||(campus!==null&&(!campus.trim()||campus.length>64))
    ||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid compliance view.'},400);

  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_transport_compliance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,p_today:academicToday(scope.state),
      p_campus:campus,p_status:status,p_page:page,
    });
    if(error) throw error;
    return academicReply(data);
  } catch(error) {
    const {code,message}=(error??{}) as {code?:string;message?:string};
    if(code==='42501') return academicReply({error:'Choose a campus assigned to you.'},403);
    if(code==='40001'&&message) return academicReply({error:message},409);
    if(familyStorageMissing(error)) return academicReply({error:'Transport compliance is waiting for the school database update.'},503);
    return academicReply({error:'Expiry reminders could not be reached. Try again shortly.'},503);
  }
}
