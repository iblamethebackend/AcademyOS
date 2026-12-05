import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {rosterStudents} from '@/features/school-setup/lib/classes';
import {
  homeworkPageSize, homeworkScopes, readHomeworkDraft, readHomeworkReview,
  type Homework, type HomeworkDetail, type HomeworkList,
} from '@/features/academics/lib/homework';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply, academicScope, type AcademicScope} from '@/server/tenancy/academic-scope';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const homeworkFields = 'id,class_id,subject,title,instructions,due_date,max_points,status,revision';
type HomeworkRow = {
  id: string; class_id: string; subject: string; title: string; instructions: string;
  due_date: string; max_points: number; status: Homework['status']; revision: number;
};
type ReviewRow = {student_id: string; status: 'not_received' | 'received' | 'graded'; score: number | null; feedback: string; revision: number};

function homeworkView(row: HomeworkRow): Homework {
  return {id:row.id,classId:row.class_id,subject:row.subject,title:row.title,instructions:row.instructions,
    dueDate:row.due_date,maxPoints:row.max_points,status:row.status,revision:row.revision};
}

function databaseError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === '22023' || code === '23514') return academicReply({error:'Check the homework details and try again.'},400);
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01')
    return academicReply({error:'Homework storage is awaiting setup.'},503);
  return academicReply({error:'Homework could not be reached. Try again shortly.'},503);
}

async function ownHomework(scope: AcademicScope, workspaceId: string, id: string) {
  const {data,error} = await scope.admin.from('academyos_homework').select(homeworkFields)
    .eq('id',id).eq('workspace_id',workspaceId).eq('teacher_member_id',scope.teacherId!).maybeSingle();
  if (error) throw error;
  return data;
}

async function readClassReviews(access: AcademicScope, id: string, roster: {id: string}[]) {
  const ids = roster.map(student => student.id);
  const batches = Array.from({length:Math.ceil(ids.length/50)},(_,index) => ids.slice(index*50,index*50+50));
  const results = await Promise.all(batches.map(batch => access.admin.from('academyos_homework_reviews')
    .select('student_id,status,score,feedback,revision').eq('homework_id',id).in('student_id',batch)));
  const reviews = new Map<string,ReviewRow>();
  for (const {data,error} of results) {
    if (error) throw error;
    for (const row of data ?? []) reviews.set(row.student_id,row);
  }
  return reviews;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const homeworkId = params.get('homeworkId');
  if (!workspaceIdPattern.test(workspaceId) || (homeworkId !== null && !workspaceIdPattern.test(homeworkId)))
    return academicReply({error:'Choose a valid homework record.'},400);
  try {
    const access = await academicScope(workspaceId,'teacher');
    if (access.failure) return access.failure;
    const scopes = homeworkScopes(access.state,access.teacherId!);
    if (homeworkId) {
      const row = await ownHomework(access,workspaceId,homeworkId);
      const scope = row && scopes.find(item => item.classId === row.class_id && item.subject === row.subject);
      if (!row || !scope) return academicReply({error:'This homework is outside your current teaching assignments.'},404);
      const detail: HomeworkDetail = {homework:homeworkView(row),scope,students:[]};
      if (row.status !== 'draft') {
        const schoolClass = access.state.classes!.find(item => item.id === row.class_id)!;
        const roster = rosterStudents(access.state,schoolClass);
        const reviews = await readClassReviews(access,row.id,roster);
        detail.students = roster.map(({id,name,admissionNo}) => {
          const record = reviews.get(id);
          return {id,name,admissionNo,review:record
            ? {status:record.status,score:record.score,feedback:record.feedback,revision:record.revision}
            : null};
        });
      }
      return academicReply(detail);
    }

    const classId = params.get('classId');
    const subject = params.get('subject');
    const page = Number(params.get('page') ?? '0');
    if (!Number.isInteger(page) || page < 0 || page > 10000 || (classId === null) !== (subject === null))
      return academicReply({error:'Choose a valid class, subject and page.'},400);
    const selected = classId === null ? scopes[0] : scopes.find(item => item.classId === classId && item.subject === subject);
    if (!selected && classId !== null)
      return academicReply({error:'You no longer teach that class and subject. Reset the class filter to continue.'},404);

    const list: HomeworkList = {scopes,selected:selected ?? null,items:[],hasMore:false,today:academicToday(access.state)};
    if (selected) {
      const offset = page * homeworkPageSize;
      const {data,error} = await access.admin.from('academyos_homework').select(homeworkFields)
        .eq('workspace_id',workspaceId).eq('teacher_member_id',access.teacherId!)
        .eq('class_id',selected.classId).eq('subject',selected.subject)
        .order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+homeworkPageSize);
      if (error) throw error;
      list.items = (data ?? []).slice(0,homeworkPageSize).map(homeworkView);
      list.hasMore = (data?.length ?? 0) > homeworkPageSize && page < 10000;
    }
    return academicReply(list);
  } catch (error) {
    return databaseError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(() => null);
  const {workspaceId,id,action,revision} = body ?? {};
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId) ||
      typeof id !== 'string' || !workspaceIdPattern.test(id) ||
      !Number.isInteger(revision) || revision < 0 || revision > 2147483646 ||
      !['save','publish','close','review'].includes(action))
    return academicReply({error:'Choose a valid homework record and action.'},400);

  try {
    const access = await academicScope(workspaceId,'teacher');
    if (access.failure) return access.failure;
    const scopes = homeworkScopes(access.state,access.teacherId!);
    const row = action === 'save' && revision === 0 ? null : await ownHomework(access,workspaceId,id);
    if (!(action === 'save' && revision === 0) && (!row ||
        !scopes.some(item => item.classId === row.class_id && item.subject === row.subject)))
      return academicReply({error:'This homework is outside your current teaching assignments.'},404);

    if (action === 'review') {
      if (!row || row.status === 'draft') return academicReply({error:'Publish this homework before recording work.'},409);
      const schoolClass = access.state.classes!.find(item => item.id === row.class_id)!;
      const studentId = body.studentId;
      if (typeof studentId !== 'string' || !rosterStudents(access.state,schoolClass).some(item => item.id === studentId))
        return academicReply({error:'Choose a student on the current class roster.'},400);
      const review = readHomeworkReview(body.review,row.max_points);
      if (!review) return academicReply({error:'Enter a valid status and, for graded work, whole points within the score limit.'},400);
      const {error} = await access.admin.rpc('academyos_review_homework',{
        p_workspace:workspaceId,p_workspace_revision:access.revision,p_teacher_member:access.teacherId,
        p_homework:id,p_student:studentId,p_revision:revision,p_status:review.status,p_score:review.score,p_feedback:review.feedback,
      });
      return error ? databaseError(error) : academicReply({saved:true});
    }

    const draft = action === 'save' ? readHomeworkDraft(body.draft) : null;
    if (action === 'save' && (!draft || !scopes.some(item => item.classId === draft.classId && item.subject === draft.subject)))
      return academicReply({error:'Enter a title, instructions and due date, then choose an assigned class and a whole point limit from 1 to 1,000.'},400);
    if (action === 'publish' && row && row.due_date < academicToday(access.state))
      return academicReply({error:'Edit the draft and choose a due date of today or later.'},400);
    const {error} = await access.admin.rpc('academyos_write_homework',{
      p_workspace:workspaceId,p_workspace_revision:access.revision,p_teacher_member:access.teacherId,
      p_homework:id,p_revision:revision,p_action:action,p_draft:draft,
    });
    return error ? databaseError(error) : academicReply({saved:true});
  } catch (error) {
    return databaseError(error);
  }
}
