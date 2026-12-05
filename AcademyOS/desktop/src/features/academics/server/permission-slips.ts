import 'server-only';

import type {NextRequest} from 'next/server';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {permissionSlipLimit} from '@/features/academics/lib/permission-slips';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {readFamilyLinks} from '@/server/tenancy/family-access';
import {schoolCalendarError} from './school-calendar';
import {serverSupabase} from '@/server/supabase/server';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const revision=(value:unknown,min:number)=>typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=2147483646;
const validPage=(page:number)=>Number.isInteger(page)&&page>=0&&page<=10000;
const invalid=(error:string)=>academicReply({error},400);

async function guardianScope(link:string) {
  const {data:{user},error}=await (await serverSupabase()).auth.getUser();
  const email=familyEmail(user?.email);
  if (error||!user?.email_confirmed_at||!email)
    return {failure:academicReply({error:'Sign in with a verified parent account.'},401)};
  const [access]=await readFamilyLinks(user,link);
  if (!access?.choice.student||access.choice.role!=='guardian')
    return {failure:academicReply({error:'Choose an active parent link for this child.'},403)};
  return {admin:adminSupabase(),args:{p_link:link,p_actor:user.id,p_email:email,p_revision:access.revision}};
}

export async function readPermissionRegister(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'), event=params.get('event');
  const status=params.get('status')??'pending', page=Number(params.get('page')??'0');
  if (!isId(workspaceId)||!isId(event)||!validPage(page)||!['all','pending','approved','declined'].includes(status))
    return invalid('Choose a valid event and response filter.');
  try {
    const scope=await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_calendar_permission_register',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_event:event,p_status:status,p_page:page,
    });
    return error?schoolCalendarError(error):academicReply(data);
  } catch (error) {
    return schoolCalendarError(error);
  }
}

export async function savePermissionSlip(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,event,eventRevision,expected,classIds,instructions,dueOn}=(await request.json().catch(()=>null))??{};
  const text=typeof instructions==='string'?instructions.trim():'';
  if (!isId(workspaceId)||!isId(event)||!revision(eventRevision,1)||!revision(expected,0)||
      !Array.isArray(classIds)||classIds.length<1||classIds.length>200||
      classIds.some(id=>typeof id!=='string'||!id||id.length>64||/[\u0000-\u001f\u007f]/.test(id))||
      new Set(classIds).size!==classIds.length||!validTaskDate(dueOn)||dueOn<'1900-01-01'||dueOn>'2100-12-31'||
      !text||text.length>permissionSlipLimit||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    return invalid('Choose classes, enter instructions, and set a reply date.');
  }
  try {
    const scope=await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_calendar_permission_slip',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_event:event,p_event_revision:eventRevision,p_expected:expected,p_classes:classIds,p_instructions:text,p_due:dueOn,
    });
    return error?schoolCalendarError(error):academicReply({saved:true});
  } catch (error) {
    return schoolCalendarError(error);
  }
}

export async function readFamilyPermissionSlips(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const link=params.get('link'),page=Number(params.get('page')??'0');
  if (!isId(link)||!validPage(page)) return invalid('Choose a valid child and permission slips page.');
  try {
    const scope=await guardianScope(link);
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_family_calendar_permission_slips',{...scope.args,p_page:page});
    return error?schoolCalendarError(error):academicReply(data);
  } catch (error) {
    return schoolCalendarError(error);
  }
}

export async function respondToPermissionSlip(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {link,event,eventRevision,slipRevision,responseRevision,decision}=(await request.json().catch(()=>null))??{};
  if (!isId(link)||!isId(event)||!revision(eventRevision,1)||!revision(slipRevision,1)||
      !revision(responseRevision,0)||(decision!=='approved'&&decision!=='declined'))
    return invalid('Choose a valid permission slip and response.');
  try {
    const scope=await guardianScope(link);
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_respond_calendar_permission_slip',{
      ...scope.args,p_event:event,p_event_revision:eventRevision,p_slip_revision:slipRevision,
      p_expected:responseRevision,p_decision:decision,
    });
    return error?schoolCalendarError(error):academicReply({saved:true});
  } catch (error) {
    return schoolCalendarError(error);
  }
}
