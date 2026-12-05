import type {NextRequest} from 'next/server';
import {academicToday,academicTimezone} from '@/features/academics/lib/academic-timetable';
import {parseExam,validExamTarget} from '@/features/exams/lib/exam-datesheets';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicScope} from '@/server/tenancy/academic-scope';
import {isUuid} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';
import {routeFailure} from '@/server/http/failure';


function failure(error:unknown) {
  return routeFailure(error,[
    {code:'23P01',status:409,error:'This exam overlaps a published exam for the same class. Choose another time.'},
    {code:'40001',status:409,error:'The datesheet changed. Refresh and try again.',db:'prefer'},
    {code:'42501',status:403,error:'This datesheet is outside your assigned campuses.',db:'prefer'},
    {code:'22023',status:400,error:'Check the exam details.',db:'prefer'},
  ],{missing:'Exam datesheets are waiting for the school database update.',unreachable:'The datesheet could not be reached. Try again.'});
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),period=params.get('period')??'upcoming';
  const campus=params.get('campus'),page=params.get('page')??'0';
  if (!isUuid(workspaceId)||(period!=='upcoming'&&period!=='all')||(campus!==null&&!validExamTarget(campus))||
      !/^\d{1,5}$/.test(page)||Number(page)>10000)
    return academicReply({error:'Choose a valid datesheet view.'},400);
  try {
    const scope=await academicScope(workspaceId,'examinations');
    if (scope.failure) return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_read_exam_datesheet',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_today:academicToday(scope.state),p_period:period,p_campus:campus,p_page:Number(page),
    });
    return error?failure(error):academicReply({...data,timezone:academicTimezone(scope.state)});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {workspaceId,id,action,expectedRevision}=payload??{};
  if (!isUuid(workspaceId)||!isUuid(id)||(action!=='save'&&action!=='publish'&&action!=='cancel')||
      !Number.isInteger(expectedRevision)||expectedRevision<0||expectedRevision>2147483646||
      (action!=='save'&&expectedRevision===0))
    return academicReply({error:'Choose a valid exam action.'},400);
  const exam=action==='save'?parseExam(payload.exam):null;
  if (action==='save'&&!exam)
    return academicReply({error:'Check the exam details and choose an end time after the start.'},400);
  try {
    const scope=await academicScope(workspaceId,'examinations');
    if (scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_change_exam_session',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_id:id,p_expected:expectedRevision,p_action:action,p_values:exam,
    });
    return error?failure(error):academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
