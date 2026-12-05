import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {activeAcademicTeachers} from '@/features/academics/server/academic-teachers';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicDatabaseError,academicReply,academicScope,readPeriods} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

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
    const [scheduled,teachers,leave] = await Promise.all([
      readPeriods(scope,workspaceId,from,from),
      oversight?[]:activeAcademicTeachers(scope,workspaceId),
      scope.admin.rpc('academyos_read_hr_coverage',{p_workspace:workspaceId,p_revision:scope.revision,p_day:from}),
    ]);
    if(leave.error&&!familyStorageMissing(leave.error)) throw leave.error;
    const unavailable = new Set<string>(leave.data??[]);
    const periods = scheduled.map(period=>({...period,teacherOnLeave:unavailable.has(period.teacherId),
      coverOnLeave:!!period.cover&&unavailable.has(period.cover.teacherId)}))
      .filter(period=>!oversight||period.cover||period.teacherOnLeave);
    return academicReply({periods,teachers:teachers.filter(teacher=>!unavailable.has(teacher.id)),
      coverageAvailable:!leave.error,today,from,through:from});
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
    if(body.teacherId!==null&&!((await activeAcademicTeachers(scope,body.workspaceId)).some(teacher=>teacher.id===body.teacherId)))
      return academicReply({error:'Choose a teacher with active school access.'},400);
    const {error} = await scope.admin.rpc('academyos_set_period_cover',{
      p_workspace:body.workspaceId,p_workspace_revision:scope.revision,p_period:body.periodId,p_period_revision:body.revision,
      p_actor:scope.userId,p_cover_teacher_member:body.teacherId,
    });
    if(error?.code==='22023'&&error.message)
      return academicReply({error:error.message},400);
    return error?academicDatabaseError(error):academicReply({saved:true});
  }catch(error){return academicDatabaseError(error);}
}
