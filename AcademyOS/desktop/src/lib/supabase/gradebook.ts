import 'server-only';
import {academicToday,periodLabels} from '@/lib/academic-timetable';
import {gradebookPageSize,type MarkEntry,type MarksWindow} from '@/lib/gradebook';
import {validSchoolTimezone} from '@/lib/school-timezones';
import {academicReply,type AcademicScope} from './academic-timetable';

const fields = 'id,class_id,teacher_member_id,subject,title,opens_on,closes_on,max_score,revision,closed_at,submitted_at';
export type MarksWindowRow = {
  id: string; class_id: string; teacher_member_id: string; subject: string; title: string;
  opens_on: string; closes_on: string; max_score: number; revision: number; closed_at: string | null; submitted_at: string | null;
};

export function marksDatabaseError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === '22023' || code === '23514') return academicReply({error:'Check the marks details and try again.'},400);
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01')
    return academicReply({error:'Gradebook storage is awaiting setup.'},503);
  return academicReply({error:'The gradebook could not be reached. Try again shortly.'},503);
}

export function marksTimezone(scope: AcademicScope) {
  const timezone = scope.state.school.timezone;
  return validSchoolTimezone(timezone) ? timezone : 'UTC';
}

export function marksPage(params: URLSearchParams) {
  const page = Number(params.get('page') ?? '0');
  return Number.isInteger(page) && page >= 0 && page <= 10000 ? page : null;
}

export function marksWindowView(scope: AcademicScope, row: MarksWindowRow, today = academicToday(scope.state)): MarksWindow {
  const status = row.submitted_at ? 'Submitted' : row.closed_at || row.closes_on < today ? 'Closed'
    : row.opens_on > today ? 'Scheduled' : 'Open';
  return {id:row.id,classId:row.class_id,teacherId:row.teacher_member_id,...periodLabels(scope.state,row.class_id,row.teacher_member_id),
    subject:row.subject,title:row.title,opensOn:row.opens_on,closesOn:row.closes_on,maxScore:row.max_score,revision:row.revision,status};
}

export async function readMarksWindows(scope: AcademicScope, workspaceId: string, page: number) {
  let query = scope.admin.from('academyos_marks_windows').select(fields).eq('workspace_id',workspaceId);
  if (scope.teacherId) query = query.eq('teacher_member_id',scope.teacherId);
  const offset = page * gradebookPageSize;
  const {data,error} = await query.order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+gradebookPageSize);
  if (error) throw error;
  return {rows:(data ?? []).slice(0,gradebookPageSize) as MarksWindowRow[],hasMore:(data?.length ?? 0)>gradebookPageSize && page<10000};
}

export async function readTeacherWindow(scope: AcademicScope, workspaceId: string, id: string): Promise<MarksWindowRow | null> {
  if (!scope.teacherId) return null;
  const {data,error} = await scope.admin.from('academyos_marks_windows').select(fields)
    .eq('workspace_id',workspaceId).eq('teacher_member_id',scope.teacherId).eq('id',id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function readMarksEntries(scope: AcademicScope, window: MarksWindowRow, students: readonly {id:string}[]) {
  const entries = new Map<string,MarkEntry>();
  const batches = Array.from({length:Math.ceil(students.length/50)},(_,index) => students.slice(index*50,index*50+50));
  const results = await Promise.all(batches.map(batch => {
    let query = scope.admin.from('academyos_marks_entries').select('student_id,kind,score,remark')
      .eq('window_id',window.id).in('student_id',batch.map(student=>student.id));
    if (window.submitted_at) query = query.eq('included_in_submission',true);
    return query;
  }));
  for (const {data,error} of results) {
    if (error) throw error;
    for (const row of data ?? [])
      entries.set(row.student_id,{studentId:row.student_id,kind:row.kind,score:row.score,remark:row.remark});
  }
  return entries;
}
