import 'server-only';

import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {pickupNameLimit,pickupRelationshipLimit} from '@/features/front-office/lib/authorised-pickup';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {serverSupabase} from '@/server/supabase/server';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const invalid=(error:string)=>academicReply({error},400);
const control=/[\u0000-\u001f\u007f]/;

function pickupError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:message||'This pickup record is outside your assignment.'},403);
  if (code==='40001') return academicReply({error:message||'The pickup permission changed. Refresh and try again.'},409);
  if (code==='23505') return academicReply({error:'This name is already on the child’s pickup list.'},409);
  if (code==='22023') return invalid(message||'Check the pickup details.');
  if (familyStorageMissing(error)) return academicReply({error:'Pickup permissions need the school database update.'},503);
  return academicReply({error:'Pickup permissions could not be reached. Try again.'},503);
}

async function pickupGuardianScope(link:string) {
  const {data:{user},error}=await (await serverSupabase()).auth.getUser();
  const email=familyEmail(user?.email);
  if (error||!user?.email_confirmed_at||!email)
    return {failure:academicReply({error:'Sign in with a verified parent account.'},401)};
  const [access]=await readFamilyLinks(user,link);
  if (!access?.choice.student||access.choice.role!=='guardian')
    return {failure:academicReply({error:'Choose an active parent link for this child.'},403)};
  return {admin:adminSupabase(),args:{p_link:link,p_actor:user.id,p_email:email,p_revision:access.revision}};
}

export async function readFamilyPickup(request:NextRequest) {
  const link=request.nextUrl.searchParams.get('link');
  if (!isId(link)) return invalid('Choose a linked child.');
  try {
    const scope=await pickupGuardianScope(link);
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_family_pickup',scope.args);
    return error?pickupError(error):academicReply(data);
  } catch (error) {
    return pickupError(error);
  }
}

export async function changeFamilyPickup(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {link,id,action,name,relationship,expiresOn}=(await request.json().catch(()=>null))??{};
  if (!isId(link)||!isId(id)||(action!=='add'&&action!=='revoke')) return invalid('Choose a valid pickup permission.');
  const person=typeof name==='string'?name.trim().replace(/\s+/g,' '):'';
  const relation=typeof relationship==='string'?relationship.trim().replace(/\s+/g,' '):'';
  if (action==='add'&&(!person||person.length>pickupNameLimit||control.test(person)||
      !relation||relation.length>pickupRelationshipLimit||control.test(relation)||
      (expiresOn!=null&&(!validTaskDate(expiresOn)||expiresOn<'1900-01-01'||expiresOn>'2100-12-31')))) {
    return invalid('Enter a full name, relationship, and a valid expiry date if needed.');
  }
  try {
    const scope=await pickupGuardianScope(link);
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_pickup_permission',{
      ...scope.args,p_id:id,p_action:action,p_name:action==='add'?person:null,
      p_relationship:action==='add'?relation:null,p_expires:action==='add'?expiresOn??null:null,
    });
    return error?pickupError(error):academicReply({saved:true});
  } catch (error) {
    return pickupError(error);
  }
}

export async function searchOfficePickup(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,query}=(await request.json().catch(()=>null))??{};
  const term=typeof query==='string'?query.trim():'';
  if (!isId(workspaceId)||term.length<2||term.length>100||control.test(term))
    return invalid('Enter at least two characters of the student’s name or admission number.');
  try {
    const scope=await academicScope(workspaceId,'office');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_search_office_pickup',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_query:term,
    });
    return error?pickupError(error):academicReply(data);
  } catch (error) {
    return pickupError(error);
  }
}

export async function checkOfficePickup(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'), studentId=params.get('studentId');
  if (!isId(workspaceId)||!studentId||studentId.length>64||control.test(studentId)) return invalid('Choose a valid student.');
  try {
    const scope=await academicScope(workspaceId,'office');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_check_office_pickup',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_student:studentId,
    });
    return error?pickupError(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {
    return pickupError(error);
  }
}
