import type {NextRequest} from 'next/server';
import {academicToday} from '@/lib/academic-timetable';
import {eligibleCoverTeachers,type LinkedCoverAccount} from '@/lib/period-cover';
import {isSameOrigin} from '@/lib/request-origin';
import {validTaskDate} from '@/lib/staff-tasks';
import {academicDatabaseError,academicReply,academicScope,readPeriods,type AcademicScope} from '@/lib/supabase/academic-timetable';
import {ownedRosterMember} from '@/lib/supabase/staff';
import {workspaceIdPattern} from '@/lib/workspace-roles';

async function availableTeachers(scope:AcademicScope,workspaceId:string){
  const accounts:LinkedCoverAccount[] = [];
  // Page the accepted links to match schools with larger rosters.
  const limit = 500;
  for(let offset=0;;offset+=limit){
    const {data,error} = await scope.admin.from('academyos_invitations').select('member_id,user_id,email')
      .eq('workspace_id',workspaceId).eq('status','accepted').not('user_id','is',null)
      .order('member_id').range(offset,offset+limit-1);
    if(error)throw error;
    for(const item of data??[]) accounts.push({memberId:item.member_id,userId:item.user_id,email:item.email,invited:true});
    if((data?.length??0)<limit)break;
  }
  if(scope.state.roleAssignments?.some(item=>item?.userId===scope.ownerId&&item.roles?.includes('Teacher'))){
    const {data,error} = await scope.admin.auth.admin.getUserById(scope.ownerId);
    if(error)throw error;
    if(data.user?.email){
      const member = ownedRosterMember(scope.state,data.user.email);
      if(member)accounts.push({memberId:member.id,userId:scope.ownerId,email:data.user.email,invited:false});
    }
  }
  return eligibleCoverTeachers(scope.state,accounts);
}

export async function GET(request:NextRequest){
  const workspaceId = request.nextUrl.searchParams.get('workspaceId')??'';
  const date = request.nextUrl.searchParams.get('date');
  const oversight = request.nextUrl.searchParams.get('view')==='director';
  if(!workspaceIdPattern.test(workspaceId)||(date!==null&&!validTaskDate(date)))
    return academicReply({error:'Choose a school and timetable date.'},400);
  try{
    const scope = await academicScope(workspaceId,oversight?'coverage':'office');
    if(scope.failure)return scope.failure;
    const today = academicToday(scope.state);
    const from = date??today;
    const [periods,teachers] = await Promise.all([
      readPeriods(scope,workspaceId,from,from,oversight),
      oversight?[]:availableTeachers(scope,workspaceId),
    ]);
    return academicReply({periods,teachers,today,from,through:from});
  }catch(error){return academicDatabaseError(error);}
}

export async function POST(request:NextRequest){
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  if(typeof body?.workspaceId!=='string'||!workspaceIdPattern.test(body.workspaceId)||
    typeof body.periodId!=='string'||!workspaceIdPattern.test(body.periodId)||
    !Number.isSafeInteger(body.revision)||body.revision<1||
    (body.teacherId!==null&&(typeof body.teacherId!=='string'||!body.teacherId||body.teacherId.length>64)))
    return academicReply({error:'Choose a scheduled period and cover teacher.'},400);
  try{
    const scope = await academicScope(body.workspaceId,'office');
    if(scope.failure)return scope.failure;
    if(body.teacherId!==null&&!((await availableTeachers(scope,body.workspaceId)).some(teacher=>teacher.id===body.teacherId)))
      return academicReply({error:'Choose a teacher with active school access.'},400);
    const {error} = await scope.admin.rpc('academyos_set_period_cover',{
      p_workspace:body.workspaceId,p_workspace_revision:scope.revision,p_period:body.periodId,p_period_revision:body.revision,
      p_actor:scope.userId,p_cover_teacher_member:body.teacherId,
    });
    return error?academicDatabaseError(error):academicReply({saved:true});
  }catch(error){return academicDatabaseError(error);}
}
