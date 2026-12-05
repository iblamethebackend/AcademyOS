import type {NextRequest} from 'next/server';
import {stopLimit,transportViews,vehicleDates,vehicleTypes,type TransportView} from '@/features/transport/lib/transport';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const timing=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function text(value:unknown,maximum:number,label:string,optional=false) {
  if(value===undefined&&optional) return '';
  if(typeof value!=='string'||value.trim().length>maximum||(!optional&&!value.trim())||/[\u0000-\u001f\u007f]/.test(value))
    throw new Error('Check '+label+'.');
  return value.trim();
}

function date(value:unknown,label:string) {
  if(value===undefined||value===null||value==='') return null;
  if(!validTaskDate(value)||value.startsWith('0000')) throw new Error('Choose a valid '+label+'.');
  return value;
}

function transportError(error:unknown,kind?:TransportView) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'Choose a record at a campus assigned to you.'},403);
  if(code==='40001'&&message) return academicReply({error:message},409);
  if(code==='22023'&&message) return academicReply({error:message},400);
  if(code==='23505') {
    const label=kind==='vehicles'?'vehicle registration':kind==='drivers'?'driver licence':kind==='routes'?'campus route code':'record';
    return academicReply({error:'This '+label+' or record already exists. Reload the register before saving.'},409);
  }
  if(code==='23503'&&kind==='routes'&&message?.includes('academyos_transport_allocations'))
    return academicReply({error:'Move the students assigned to this stop before removing it.'},409);
  if(['23502','23503','23514','22007','22008'].includes(code??'')) return academicReply({error:'Check the record details and try again.'},400);
  if(familyStorageMissing(error)) return academicReply({error:'Transport is waiting for the school database update.'},503);
  return academicReply({error:'Transport records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId');
  const view=params.get('view')??'vehicles';
  const page=Number(params.get('page')??0);
  let campus:string|null,query:string;
  try {
    const selected=params.get('campus');
    campus=selected===null?null:text(selected,64,'the campus');
    query=text(params.get('q')??'',100,'the search text',true);
  } catch(error) {return academicReply({error:(error as Error).message},400)}
  if(!uuid(workspaceId)||(view!=='options'&&!Object.hasOwn(transportViews,view))||(view==='options'&&!campus)
    ||!Number.isInteger(page)||page<0||page>10000) return academicReply({error:'Choose a valid Transport view.'},400);
  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_transport',{
      p_workspace:workspaceId,p_revision:scope.revision,p_member:scope.memberId,
      p_view:view,p_campus:campus,p_query:query,p_page:page,
    });
    return error?transportError(error):academicReply(data);
  } catch(error) {return transportError(error)}
}

function writeValues(kind:TransportView,body:Record<string,unknown>) {
  const {revision,active}=body;
  if(revision!==undefined&&(typeof revision!=='number'||!Number.isInteger(revision)||revision<1||revision>=2147483647))
    throw new Error('Reload Transport before editing this record.');
  if(typeof active!=='boolean') throw new Error('Choose an active or inactive status.');
  const common={revision,active,...(revision===undefined?{campusId:text(body.campusId,64,'the campus')}:{})};
  if(kind==='vehicles') {
    const {capacity,type}=body;
    if(typeof capacity!=='number'||!Number.isInteger(capacity)||capacity<1||capacity>1000
      ||typeof type!=='string'||!Object.hasOwn(vehicleTypes,type))
      throw new Error('Choose a vehicle type and a seat capacity from 1 to 1,000.');
    return {...common,type,capacity,registration:text(body.registration,32,'the registration'),
      gpsReference:text(body.gpsReference,80,'the GPS device ID',true),
      ...Object.fromEntries(Object.entries(vehicleDates).map(([key,label])=>[key,date(body[key],label.toLowerCase())]))};
  }
  const name=text(body.name,100,kind==='drivers'?'the driver name':'the route name');
  if(kind==='drivers') return {...common,name,licence:text(body.licence,48,'the licence number'),
    phone:text(body.phone,32,'the phone number',true),licenceUntil:date(body.licenceUntil,'licence expiry date'),
    verificationOn:date(body.verificationOn,'police verification date')};

  const {vehicleId,driverId,stops}=body;
  if((vehicleId&& !uuid(vehicleId))||(driverId&& !uuid(driverId))) throw new Error('Choose a valid vehicle and driver.');
  if(!Array.isArray(stops)||stops.length<1||stops.length>stopLimit) throw new Error('Add between 1 and '+stopLimit+' stops.');
  const checked=stops.map((entry:unknown,index:number)=>{
    if(!entry||typeof entry!=='object') throw new Error('Check stop '+(index+1)+'.');
    const stop=entry as Record<string,unknown>;
    const pickup=text(stop.pickup,5,'the pickup time at stop '+(index+1),true);
    const dropoff=text(stop.dropoff,5,'the drop-off time at stop '+(index+1),true);
    if(!uuid(stop.id)||(!pickup&&!dropoff)||(pickup&&!timing.test(pickup))||(dropoff&&!timing.test(dropoff)))
      throw new Error('Enter a valid pickup or drop-off time at stop '+(index+1)+'.');
    return {id:stop.id,name:text(stop.name,100,'the name of stop '+(index+1)),
      landmark:text(stop.landmark,180,'the landmark at stop '+(index+1),true),pickup:pickup||null,dropoff:dropoff||null};
  });
  if(new Set(checked.map(stop=>stop.id.toLowerCase())).size!==checked.length) throw new Error('A stop is listed twice.');
  return {...common,name,code:text(body.code,32,'the route code'),vehicleId:vehicleId||null,driverId:driverId||null,stops:checked};
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,id,kind}=body??{};
  if(!uuid(workspaceId)||!uuid(id)||typeof kind!=='string'||!Object.hasOwn(transportViews,kind))
    return academicReply({error:'Choose a valid Transport record.'},400);
  const view=kind as TransportView;
  try {
    const scope=await academicScope(workspaceId,'transport');
    if(scope.failure) return scope.failure;
    let values;
    try {values=writeValues(view,body)}
    catch(error) {return academicReply({error:error instanceof Error?error.message:'Check the Transport record.'},400)}
    const {error}=await scope.admin.rpc('academyos_write_transport',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_kind:view,p_id:id,p_values:values,
    });
    return error?transportError(error,view):academicReply({saved:true});
  } catch(error) {return transportError(error,view)}
}
