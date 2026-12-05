import type {NextRequest} from 'next/server';
import {academicToday,periodTeacherSubjects} from '@/features/academics/lib/academic-timetable';
import {rosterStudents} from '@/features/school-setup/lib/classes';
import {readMarksEntries as validateEntries,type MarksSheet,type TeacherMarks} from '@/features/academics/lib/gradebook';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope,type AcademicScope} from '@/server/tenancy/academic-scope';
import {marksDatabaseError,marksPage,marksTimezone,marksWindowView,readMarksEntries,readMarksWindows,readTeacherWindow,type MarksWindowRow} from '@/features/academics/server/gradebook';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function assignedClass(scope: AcademicScope, row: MarksWindowRow) {
  return periodTeacherSubjects(scope.state,row.class_id,scope.teacherId!).includes(row.subject)
    ? scope.state.classes?.find(cls=>cls.id===row.class_id) : undefined;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const id = params.get('id');
  const page = marksPage(params);
  if (!workspaceIdPattern.test(workspaceId) || (id !== null && !workspaceIdPattern.test(id)) || page === null)
    return academicReply({error:'Choose a valid marks window.'},400);
  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    if (!id) {
      const {rows,hasMore} = await readMarksWindows(scope,workspaceId,page);
      const result: TeacherMarks = {windows:rows.filter(row=>assignedClass(scope,row)).map(row=>marksWindowView(scope,row,today)),hasMore};
      return academicReply(result);
    }

    const row = await readTeacherWindow(scope,workspaceId,id);
    const schoolClass = row && assignedClass(scope,row);
    if (!row || !schoolClass) return academicReply({error:'This marks window is outside your current teaching assignments.'},404);
    const roster = rosterStudents(scope.state,schoolClass);
    const entries = await readMarksEntries(scope,row,roster);
    const sheet: MarksSheet = {
      window:marksWindowView(scope,row,today),
      students:roster.filter(student=>!row.submitted_at || entries.has(student.id)).map(({id,name,admissionNo})=>({
        id,name,admissionNo,entry:entries.get(id) ?? {studentId:id,kind:'Missing',score:null,remark:''},
      })),
    };
    return academicReply(sheet);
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
      !Number.isInteger(revision) || revision < 1 || revision > 2147483646 || (action !== 'save' && action !== 'submit'))
    return academicReply({error:'Choose a valid marks sheet and action.'},400);
  try {
    const scope = await academicScope(workspaceId,'teacher');
    if (scope.failure) return scope.failure;
    const row = await readTeacherWindow(scope,workspaceId,id);
    const schoolClass = row && assignedClass(scope,row);
    if (!row || !schoolClass) return academicReply({error:'This marks window is outside your current teaching assignments.'},404);
    if (marksWindowView(scope,row).status !== 'Open')
      return academicReply({error:'The marks window is locked or outside its entry dates.'},409);
    const submitting = action === 'submit';
    const entries = validateEntries(body.entries,rosterStudents(scope.state,schoolClass),row.max_score,submitting);
    if (!entries) return academicReply({error:submitting
      ? 'Record a score, absence or exemption for every student before submitting.'
      : 'Check the current class roster, mark types and maximum score.'},400);
    const {error} = await scope.admin.rpc('academyos_save_marks',{
      p_workspace:workspaceId,p_workspace_revision:scope.revision,p_id:id,p_revision:revision,
      p_teacher:scope.teacherId,p_timezone:marksTimezone(scope),p_submit:submitting,p_entries:entries,
    });
    return error ? marksDatabaseError(error) : academicReply({saved:true});
  } catch (error) {
    return marksDatabaseError(error);
  }
}
