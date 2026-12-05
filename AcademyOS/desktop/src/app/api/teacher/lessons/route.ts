import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {homeworkScopes} from '@/features/academics/lib/homework';
import {lessonActions,lessonPageSize,lessonYear,readLessonChange,type LessonAction,type LessonPlanner} from '@/features/academics/lib/lesson-planner';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {lessonDatabaseError} from '@/features/academics/server/lesson-planner';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspace = params.get('workspaceId')??'';
  const classId = params.get('classId');
  const subject = params.get('subject');
  const page = Number(params.get('page')??'0');
  if (!workspaceIdPattern.test(workspace) || (classId===null)!==(subject===null) ||
      !Number.isInteger(page) || page<0 || page>10000) {
    return academicReply({error:'Choose a valid school, class, subject and page.'},400);
  }
  try {
    const access = await academicScope(workspace,'teacher');
    if (access.failure) return access.failure;
    const scopes = homeworkScopes(access.state,access.teacherId!);
    const selected = classId===null?scopes[0]:scopes.find(item=>item.classId===classId && item.subject===subject);
    if (classId!==null && !selected) return academicReply({error:'This class and subject is outside your current teaching assignments.'},404);
    const year = lessonYear(access.state.academic);
    const planner:LessonPlanner = {scopes,selected:selected??null,year,today:academicToday(access.state),topics:[],plans:[],hasMore:false};
    if (selected && year) {
      const {data,error} = await access.admin.rpc('academyos_read_lesson_planner',{
        p_workspace:workspace,p_workspace_revision:access.revision,p_member:access.teacherId,
        p_class:selected.classId,p_subject:selected.subject,p_year:year.start,p_offset:page*lessonPageSize,
      });
      if (error) throw error;
      if (!data) return academicReply({error:'School setup changed. Reload your lesson planner.'},409);
      const result = data as Pick<LessonPlanner,'topics'|'plans'>;
      planner.topics = result.topics;
      planner.plans = result.plans.slice(0,lessonPageSize);
      planner.hasMore = result.plans.length>lessonPageSize && page<10000;
    }
    return academicReply(planner);
  } catch (error) {
    return lessonDatabaseError(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,id,action,revision,classId,subject} = body??{};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) ||
      typeof id!=='string' || !workspaceIdPattern.test(id) ||
      !Number.isInteger(revision) || revision<0 || revision>2147483646 ||
      !lessonActions.includes(action) || (revision===0 && action!=='save_topic' && action!=='save_plan')) {
    return academicReply({error:'Choose a valid record and action.'},400);
  }
  try {
    const access = await academicScope(workspaceId,'teacher');
    if (access.failure) return access.failure;
    const selected = homeworkScopes(access.state,access.teacherId!).find(item=>item.classId===classId && item.subject===subject);
    if (!selected) return academicReply({error:'This class and subject is outside your current teaching assignments.'},404);
    const year = lessonYear(access.state.academic);
    if (!year || body.yearStart!==year.start) return academicReply({error:'Check the active academic year and reload your lesson planner.'},409);
    const change = readLessonChange(action as LessonAction,body.data,year);
    if (!change) return academicReply({error:'Check the topic, lesson dates, title and objective.'},400);
    const {error} = await access.admin.rpc('academyos_write_lesson_planner',{
      p_workspace:workspaceId,p_workspace_revision:access.revision,p_member:access.teacherId,p_class:selected.classId,
      p_subject:selected.subject,p_year:year.start,p_record:id,p_revision:revision,p_action:action,p_data:change,
    });
    return error?lessonDatabaseError(error):academicReply({saved:true});
  } catch (error) {
    return lessonDatabaseError(error);
  }
}
