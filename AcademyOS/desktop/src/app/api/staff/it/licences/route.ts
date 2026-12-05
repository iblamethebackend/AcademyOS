import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {licenceFilters} from '@/features/it/lib/it-software-licences';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid = (value:unknown): value is string => typeof value==='string' && workspaceIdPattern.test(value);

function cleanText(value:unknown,max:number) {
  if (typeof value!=='string') return undefined;
  const trimmed=value.trim();
  return trimmed && trimmed.length<=max && !/[\u0000-\u001f\u007f]/.test(trimmed)?trimmed:undefined;
}

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'You can only manage licences at your assigned campuses.'},403);
  if (code==='40001') return academicReply({error:message||'This licence changed. Refresh and try again.'},409);
  if (code==='23505') return academicReply({error:'This licence record already exists. Reload the register.'},409);
  if (code==='22023' || code==='23502' || code==='23514') return academicReply({error:'Check the licence details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Software licences are waiting for the school database update.'},503);
  return academicReply({error:'Software licences could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const filter=params.get('filter')??'active',page=Number(params.get('page')??0);
  if (!uuid(workspaceId) || campus!==null && !cleanText(campus,64) ||
    filter!=='summary' && !Object.hasOwn(licenceFilters,filter) || !Number.isInteger(page) || page<0 || page>10000)
    return academicReply({error:'Choose a valid licence view.'},400);

  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_it_software_licences',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_today:academicToday(scope.state),p_filter:filter,p_page:page,
    });
    return error?failure(error):academicReply(data);
  } catch (error) {return failure(error)}
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,revision,seats,expiresOn,archived}=body??{};
  const campus=revision===undefined?cleanText(body?.campusId,64):null;
  const software=cleanText(body?.software,120);
  const rawVendor=body?.vendor;
  const vendor=rawVendor==null || typeof rawVendor==='string' && !rawVendor.trim()?null:cleanText(rawVendor,120);
  if (!uuid(workspaceId) || !uuid(id) || !software || vendor===undefined ||
    revision===undefined && (!campus || archived===true) ||
    revision!==undefined && (!Number.isInteger(revision) || revision<1 || revision>=2147483647) ||
    archived!==undefined && typeof archived!=='boolean' ||
    seats!=null && (!Number.isInteger(seats) || seats<1 || seats>1000000) ||
    !validTaskDate(expiresOn) || expiresOn.startsWith('0000-'))
    return academicReply({error:'Enter valid licence details and an expiry date.'},400);

  try {
    const scope=await academicScope(workspaceId,'school_it');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_it_software_licence',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_campus:campus,p_expected:revision??null,
      p_values:{software,vendor,seats:seats??null,expiresOn,archived:archived??false},
    });
    return error?failure(error):academicReply({saved:true});
  } catch (error) {return failure(error)}
}
