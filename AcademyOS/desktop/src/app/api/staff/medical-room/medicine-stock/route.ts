import type {NextRequest} from 'next/server';
import {medicineQuantityLimit,medicineStockActions,medicineStockFilters} from '@/features/medical/lib/medicine-stock';
import {medicalPage,medicalRecordKey} from '@/features/medical/lib/medical-room';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const quantity=(value:unknown):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=medicineQuantityLimit;
function field(value:unknown,limit:number) {
  if(typeof value!=='string')return undefined;
  const text=value.trim();
  return text.length<=limit&&!/[\u0000-\u001f\u007f]/.test(value)?text:undefined;
}

function medicineError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'Choose a record at one of your assigned campuses.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='23505')return academicReply({error:'A medicine name or batch number is already in use in this register.'},409);
  if(code==='22023'||code==='23514'||code==='22007'||code==='22008'||code==='22P02')
    return academicReply({error:'Check the medicine or batch details and try again.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Medicine stock is waiting for the school database update.'
    :'Medicine stock could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),medicine=params.get('medicine');
  const filter=params.get('filter')??'all',query=field(params.get('q')??'',100),page=medicalPage(params.get('page'));
  if(!uuid(workspaceId)||(campus!==null&&!medicalRecordKey(campus))||(medicine!==null&&(!uuid(medicine)||!campus))
    ||!Object.hasOwn(medicineStockFilters,filter)||query===undefined||page===null)
    return academicReply({error:'Choose a valid medicine stock view.'},400);
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_medicine_stock',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_medicine:medicine,p_filter:filter,p_query:query,p_page:page,
    });
    return error?medicineError(error):academicReply(data);
  } catch(error) {return medicineError(error)}
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campus,id,medicine,action,revision}=body??{};
  if(!uuid(workspaceId)||!medicalRecordKey(campus)||!uuid(id)||!medicineStockActions.some(option=>option===action))
    return academicReply({error:'Choose a valid medicine stock action.'},400);
  const editing=action==='edit_medicine'||action==='edit_batch';
  if(editing&&(!Number.isInteger(revision)||revision<1||revision>=2147483647))
    return academicReply({error:'Refresh this stock record before saving.'},400);

  let values;
  if(action==='add_medicine'||action==='edit_medicine') {
    const name=field(body.name,100),unit=field(body.unit,32),minimum=body.minimum;
    if(!name||!quantity(minimum)||(action==='add_medicine'&&!unit))
      return academicReply({error:'Enter a medicine name, counting unit and minimum stock in whole units.'},400);
    values={name,unit,minimum};
  } else {
    const code=field(body.code,64),{expiresOn,quantity:counted}=body;
    if(!uuid(medicine)||!code||!quantity(counted)||!validTaskDate(expiresOn)||expiresOn.startsWith('0000'))
      return academicReply({error:'Choose a medicine and enter a batch number, whole-unit quantity and expiry date.'},400);
    values={code,expiresOn,quantity:counted};
  }
  try {
    const scope=await academicScope(workspaceId,'medical');
    if(scope.failure)return scope.failure;
    const {error}=await scope.admin.rpc('academyos_write_medicine_stock',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_action:action,p_id:id,p_medicine:action.endsWith('_batch')?medicine:null,
      p_expected:editing?revision:null,p_values:values,
    });
    return error?medicineError(error):academicReply({saved:true});
  } catch(error) {return medicineError(error)}
}
