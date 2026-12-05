import {signupsPaused,signupPauseMessage} from '@/features/account/lib/signup-availability';
import {validSchoolTimezone} from '@/shared/lib/school-timezones';
import type {NextRequest} from 'next/server';
import {cookies} from 'next/headers';
import {workspaceDatabaseError} from '@/server/supabase/workspace-database-error';
import {adminSupabase} from '@/server/supabase/admin';
import {serverSupabase} from '@/server/supabase/server';
import {liveSupabase} from '@/shared/lib/supabase/config';
import {validDepartmentConfiguration} from '@/features/school-setup/lib/departments';
import {validAchievementConfiguration} from '@/features/school-setup/lib/school-achievements';
import {validCampusConfiguration,validSchoolImage} from '@/features/school-setup/lib/campuses';
import {validClassConfiguration} from '@/features/school-setup/lib/classes';
import {validMemberPhotos} from '@/features/people/lib/member-photos';
import {validStudentPortalGrade} from '@/features/family-portal/lib/family-portals';
import {readParentTeacherReplyHours} from '@/features/communications/lib/parent-teacher-messages';
import {initialState,slugValid,type State} from '@/features/school-setup/lib/model';
import {makeRegisteredState,schoolRegistrationErrors,type Registration} from '@/features/account/lib/school-registration';
import {hasOperationalChanges,preservesDepartmentRecords,schoolAdminConfiguration,schoolAdminWorkspace,validSetupFileChanges,type StoredWorkspaceConfiguration} from '@/features/school-setup/lib/school-admin';
import {isSameOrigin} from '@/server/http/request-origin';
import {selectAccountWorkspace} from '@/server/auth/account-access';
import {tenantWriteCheck} from '@/features/admin/server/tenant-access';
import {academicReply} from '@/server/http/reply';
const selectedCookie='academyos-workspace';
function databaseFailure(code?:string){const {status,...body}=workspaceDatabaseError(code);return academicReply(body,status)}
function compatible(sample:unknown,value:unknown):boolean{if(Array.isArray(sample))return Array.isArray(value)&&value.length<=2000&&(sample.length?value.every(v=>compatible(sample[0],v)):value.every(v=>typeof v==='string'));if(sample&&typeof sample==='object')return !!value&&typeof value==='object'&&Object.entries(sample).every(([k,v])=>compatible(v,(value as Record<string,unknown>)[k]));return typeof sample===typeof value}
class AuthUnavailable extends Error {}
function failure(error:unknown,message:string){return error instanceof AuthUnavailable?academicReply({error:'The server cannot reach Supabase to verify your session. Your school details are still on this page. Start the dev server from your local terminal, then retry.',code:'AUTH_UNAVAILABLE'},503):academicReply({error:message},503)}
async function identity(){
 if(!liveSupabase)throw new Error('Live Supabase mode is not enabled.');
 const client=await serverSupabase();
 let result:Awaited<ReturnType<typeof client.auth.getUser>>;
 try{result=await client.auth.getUser()}catch{throw new AuthUnavailable()}
 const {data,error}=result;
 if(error&&(error.name==='AuthRetryableFetchError'||error.status===0||(error.status??0)>=500))throw new AuthUnavailable();
 if(error||!data.user)return null;
 return {client,user:data.user};
}
function selectWorkspace(id:string){return selectAccountWorkspace({workspaceId:id,kind:'owner',destination:'/workspace'})}
export async function GET(){
 try{
  const value=await identity();
  if(!value)return academicReply({error:'Sign in to continue.'},401);
  const {user}=value;
  const selected=(await cookies()).get(selectedCookie)?.value;
  const admin=adminSupabase();
  const owned=()=>admin.from('academyos_workspaces').select('id,slug,school_name,configuration,revision')
   .eq('owner_id',user.id).order('created_at',{ascending:true}).limit(1);
  let result=await (selected?owned().eq('id',selected):owned()).maybeSingle();
  if(!result.error&&!result.data&&selected)result=await owned().maybeSingle();
  if(result.error)return databaseFailure(result.error.code);
  if(!result.data)return academicReply({error:'No school workspace is linked to this account.',code:'NO_WORKSPACE'},404);
  const workspace=schoolAdminWorkspace(result.data,user.email);
  if(result.data.configuration.departments?.some((department:{templateId?:string})=>department.templateId==='custom')){
   const {data:locks,error}=await admin.rpc('academyos_custom_department_locks',{p_workspace:result.data.id,p_actor:user.id});
   if(error&&error.code!=='PGRST202')return databaseFailure(error.code);
   if(Array.isArray(locks))workspace.lockedDepartmentIds=[...new Set([...workspace.lockedDepartmentIds,...locks])];
  }
  return academicReply({workspace});
 }catch(error){return failure(error,'Unable to connect to school storage.')}
}
export async function POST(request:NextRequest){if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);try{const value=await identity();if(!value)return academicReply({error:'Sign in to continue.'},401);const {client,user}=value;const body=await request.json();if(body.action==='select'){if(!slugValid(body.slug||''))return academicReply({error:'Enter your school workspace code.'},400);const {data,error}=await client.from('academyos_workspaces').select('id').eq('owner_id',user.id).eq('slug',body.slug).maybeSingle();if(error)return databaseFailure(error.code);if(!data)return academicReply({error:'This account does not have access to that school.'},403);await selectWorkspace(data.id);return academicReply({ok:true})}
 if(signupsPaused)return academicReply({error:signupPauseMessage},403);
 if (!user.email_confirmed_at) return academicReply({error:'Verify your owner email before creating a school.'},403);
 const input = body.school as Registration;
 if (!input || !['ownerName','name','slug','board','city','phone','address'].every(key => typeof (input as unknown as Record<string,unknown>)[key] === 'string')) {
  return academicReply({error:'Complete your school details.'},400);
 }
 const [errorMessage] = Object.values(schoolRegistrationErrors(input));
 if (errorMessage) return academicReply({error:errorMessage},400);
 if (input.timezone && !validSchoolTimezone(input.timezone)) return academicReply({error:'Choose a valid school timezone.'},400);
 const school = {...input, ownerName:input.ownerName.trim(), address:input.address.trim(), email:user.email!};
 const configuration = makeRegisteredState(school);
 const {data,error} = await adminSupabase().from('academyos_workspaces')
  .insert({owner_id:user.id,slug:school.slug,school_name:school.name,configuration:{...configuration,setupActivity:configuration.activity}}).select('id').single();
 if (error) return databaseFailure(error.code);
 await selectWorkspace(data.id);
 return academicReply({ok:true,id:data.id},201);
 }catch(error){return failure(error,'School creation could not be completed. Please try again.')}}
export async function PATCH(request:NextRequest){
 if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
 try{
  const value=await identity();
  if(!value)return academicReply({error:'Sign in to continue.'},401);
  const {user}=value;
  if(!user.email_confirmed_at)return academicReply({error:'Verify your email before saving school changes.'},403);
  // Suspended, cancelled and trial-expired schools are read-only (platform lifecycle).
  // Only for a school this account owns: the answer must never describe another school's status.
  const lifecycleWorkspace=(await cookies()).get(selectedCookie)?.value;
  const ownedLifecycle=lifecycleWorkspace?(await adminSupabase().from('academyos_workspaces').select('id')
   .eq('id',lifecycleWorkspace).eq('owner_id',user.id).maybeSingle()).data:null;
  const lifecycle=ownedLifecycle?await tenantWriteCheck(ownedLifecycle.id as string):null;
  if(lifecycle)return academicReply({error:lifecycle.error,code:lifecycle.code},lifecycle.status);
  const body=await request.json().catch(()=>null);
  const state=body?.state as State | undefined;
  if(!state||!compatible(initialState,state)||!Number.isInteger(body?.revision)||JSON.stringify(state).length>1500000)
   return academicReply({error:'The school update is incomplete or too large.'},400);
  if(hasOperationalChanges(state))return academicReply({error:'School Admin can save school setup only.'},403);
  if(state.parentTeacherReplyHours!=null){
   const hours=readParentTeacherReplyHours(state.parentTeacherReplyHours);
   if(!hours)return academicReply({error:'Choose reply days and an end time after the start time.'},400);
   state.parentTeacherReplyHours=hours;
  }
  if(!validDepartmentConfiguration(state)||!validAchievementConfiguration(state)||!validCampusConfiguration(state)||
    !validClassConfiguration(state)||!validMemberPhotos(state)||!validSchoolImage(state.brand.logo)||!state.members.length||!state.academic.grades.length||
    (state.brand.studentPortalMinGrade!==undefined&&!validStudentPortalGrade(state.brand.studentPortalMinGrade)))
   return academicReply({error:'Check your school setup and try again.'},400);

  const selected=(await cookies()).get(selectedCookie)?.value;
  if(!selected)return academicReply({error:'Select your school workspace first.'},400);
  if(body.workspaceId!==selected)return academicReply({error:'Your selected school changed. Reload this workspace before saving.'},409);
  const admin=adminSupabase();
  const {data:row,error:readError}=await admin.from('academyos_workspaces').select('configuration')
   .eq('id',selected).eq('owner_id',user.id).eq('revision',body.revision).maybeSingle();
  if(readError)return databaseFailure(readError.code);
  const stale=()=>academicReply({error:'This workspace changed in another tab. Reload before saving further changes.'},409);
  if(!row)return stale();
  const current=row.configuration as StoredWorkspaceConfiguration;
  // Plan limits: growth past the school's plan is refused.
  const blocked=await tenantWriteCheck(selected,
   {students:current.students?.length??0,staff:current.members?.length??0,campuses:current.campuses?.length??0},
   {students:state.students.length,staff:state.members.length,campuses:state.campuses.length});
  if(blocked)return academicReply({error:blocked.error,code:blocked.code},blocked.status);
  const existingIds=new Set(current.campuses.map(campus=>campus.id));
  if(state.campuses.some(campus=>!existingIds.has(campus.id)&&(campus.address?.trim().length??0)<5))
   return academicReply({error:'Enter the full address for each new campus.'},400);
  if(!preservesDepartmentRecords(current,state))
   return academicReply({error:'A department with existing records must keep its workspace type and cannot be removed from setup.'},409);
  if(!validSetupFileChanges(current,state,selected))
   return academicReply({error:'Check that the attached files were uploaded in this school workspace.'},400);

  // The revision check protects operational records from stale setup saves.
  const {data,error}=await admin.from('academyos_workspaces')
   .update({configuration:schoolAdminConfiguration(current,state,user.email),school_name:state.school.name,revision:body.revision+1,updated_at:new Date().toISOString()})
   .eq('id',selected).eq('owner_id',user.id).eq('revision',body.revision).select('revision').maybeSingle();
  if(error?.code==='P0001'&&[
   'A custom department or campus with records cannot be removed or change workspace type.',
   'Return all issued stock before disabling Inventory or Issue and Return.',
   'Cancel upcoming bookings before disabling the calendar or removing or moving a booked resource.',
   'Move all cases out of a pipeline stage before removing it.',
  ].includes(error.message))
   return academicReply({error:error.message},409);
  if(error)return databaseFailure(error.code);
  if(!data)return stale();
  return academicReply({revision:data.revision});
 }catch(error){return failure(error,'Unable to save school changes.')}
}
