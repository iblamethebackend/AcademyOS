import type {NextRequest} from 'next/server';
import {academicToday,periodTeacherSubjects} from '@/features/academics/lib/academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {readMarksWindow,type DirectorMarks,type MarksTarget} from '@/features/academics/lib/gradebook';
import {isSameOrigin} from '@/server/http/request-origin';
import {activeAcademicTeachers} from '@/features/academics/server/academic-teachers';
import {academicReply,academicScope,type AcademicScope} from '@/server/tenancy/academic-scope';
import {marksDatabaseError,marksPage,marksTimezone,marksWindowView,readMarksWindows} from '@/features/academics/server/gradebook';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

async function marksTargets(scope: AcademicScope, workspaceId: string) {
  const teachers = new Map((await activeAcademicTeachers(scope,workspaceId)).map(teacher=>[teacher.id,teacher.name]));
  const subjects = new Set(scope.state.academic.subjects);
  const targets: MarksTarget[] = [];
  for (const cls of scope.state.classes ?? []) {
    for (const assignment of cls.subjectTeachers ?? []) {
      const teacherName = teachers.get(assignment.memberId);
      if (teacherName && subjects.has(assignment.subject))
        targets.push({classId:cls.id,className:schoolClassName(cls),subject:assignment.subject,teacherId:assignment.memberId,teacherName});
    }
  }
  return targets;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const page = marksPage(params);
  if (!workspaceIdPattern.test(workspaceId) || page === null)
    return academicReply({error:'Choose a valid school and page.'},400);
  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    if (params.get('view') === 'targets') return academicReply({targets:await marksTargets(scope,workspaceId),today});
    const {rows,hasMore} = await readMarksWindows(scope,workspaceId,page);
    const progress = new Map<string,{completed:number;total:number}>();
    if (rows.length) {
      const {data,error} = await scope.admin.rpc('academyos_marks_progress',{p_workspace:workspaceId,p_ids:rows.map(window=>window.id)});
      if (error) throw error;
      for (const item of data ?? []) progress.set(item.window_id,{completed:item.completed,total:item.total});
    }
    const result: DirectorMarks = {windows:rows.map(row=>({...marksWindowView(scope,row,today),
      ...(progress.get(row.id) ?? {completed:0,total:0}),
    })),hasMore};
    return academicReply(result);
  } catch (error) {
    return marksDatabaseError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,id,revision,action} = body ?? {};
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId) ||
      typeof id !== 'string' || !workspaceIdPattern.test(id) ||
      (action !== 'create' && action !== 'close') ||
      (action === 'create' ? revision !== 0 : !Number.isInteger(revision) || revision < 1 || revision > 2147483646))
    return academicReply({error:'Choose a valid marks window and action.'},400);
  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const details = action === 'create' ? readMarksWindow(body.details,academicToday(scope.state)) : null;
    if (action === 'create') {
      if (!details)
        return academicReply({error:'Enter a title, valid entry dates, and a maximum score from 1 to 1,000.'},400);
      if (!periodTeacherSubjects(scope.state,details.classId,details.teacherId).includes(details.subject) ||
          !(await activeAcademicTeachers(scope,workspaceId)).some(teacher=>teacher.id===details.teacherId))
        return academicReply({error:'Choose a teacher with active access to that class and subject.'},400);
    }
    const {error} = await scope.admin.rpc('academyos_manage_marks_window',{
      p_workspace:workspaceId,p_workspace_revision:scope.revision,p_id:id,p_revision:revision,p_action:action,
      p_timezone:marksTimezone(scope),p_details:details,
    });
    return error ? marksDatabaseError(error) : academicReply({saved:true});
  } catch (error) {
    return marksDatabaseError(error);
  }
}
