import type {NextRequest} from 'next/server';
import {careerGuidanceParticipantLimit} from '@/lib/counselling';
import {medicalPage,medicalRecordKey} from '@/lib/medical-room';
import {isSameOrigin} from '@/lib/request-origin';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {counsellingBody,counsellingDate,counsellingError,counsellingTime} from '@/lib/supabase/counselling';
import {workspaceIdPattern} from '@/lib/workspace-roles';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId');
  const view = params.get('view') ?? 'upcoming';
  const classId = params.get('classId');
  const id = params.get('id');
  const page = medicalPage(params.get('page'));

  if (!workspaceId || !workspaceIdPattern.test(workspaceId)
    || !['upcoming','classes','students','participants'].includes(view)
    || (view==='students' ? !medicalRecordKey(classId) : classId!==null)
    || (view==='participants' ? !id || !workspaceIdPattern.test(id) : id!==null)
    || page===null || (view!=='upcoming' && page!==0)) {
    return academicReply({error:'Choose a valid career guidance view.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.rpc('academyos_read_career_guidance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_view:view,p_class:classId,p_session:id,p_page:page,
    });
    return error ? counsellingError(error) : academicReply(data);
  } catch (error) {
    return counsellingError(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,id,action,classId,topic,sessionOn,startsAt,students} = await counsellingBody(request);
  if (typeof workspaceId !== 'string' || !workspaceIdPattern.test(workspaceId)
    || typeof id !== 'string' || !workspaceIdPattern.test(id)
    || (action!=='schedule' && action!=='cancel')) {
    return academicReply({error:'Choose a valid career guidance action.'},400);
  }

  if (action==='schedule' && (!medicalRecordKey(classId) || typeof topic!=='string' || topic.trim().length<1
    || topic.trim().length>120 || !counsellingDate(sessionOn) || !counsellingTime(startsAt)
    || !Array.isArray(students) || students.length<1 || students.length>careerGuidanceParticipantLimit
    || !students.every(medicalRecordKey))) {
    return academicReply({error:'Enter a topic, class, date and start time, and choose students from your caseload.'},400);
  }

  try {
    const scope = await academicScope(workspaceId,'counsellor');
    if (scope.failure) return scope.failure;
    const {error} = await scope.admin.rpc('academyos_change_career_guidance',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_action:action,p_id:id,
      p_class:action==='schedule'?classId:null,p_topic:action==='schedule'?topic:null,
      p_session_on:action==='schedule'?sessionOn:null,p_starts_at:action==='schedule'?startsAt:null,
      p_students:action==='schedule'?students:null,
    });
    return error ? counsellingError(error) : academicReply({ok:true});
  } catch (error) {
    return counsellingError(error);
  }
}
