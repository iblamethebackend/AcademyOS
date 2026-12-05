import type {NextRequest} from 'next/server';
import {isSameOrigin} from '@/server/http/request-origin';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {alumniCampus,alumniText} from '@/features/alumni/lib/alumni-outreach';
import {isMentoringStatus} from '@/features/alumni/lib/alumni-mentoring';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

const uuid = (value:unknown):value is string => typeof value==='string' && workspaceIdPattern.test(value);

function failure(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:'An active Alumni & Outreach assignment for this campus is required.'},403);
  if(code==='40001') return academicReply({error:message||'The request changed. Refresh and try again.'},409);
  if(code==='22023') return academicReply({error:message||'Check the mentoring details.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Mentoring requests will be available after the database update.'
    :'Mentoring records could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus');
  const page=params.get('page')??'0',view=params.get('view')??'requests';
  const status=params.get('status')??'all',query=alumniText(params.get('query')??'',100);
  if(!uuid(workspaceId)||!alumniCampus(campus)||!/^\d{1,6}$/.test(page)||Number(page)>100000
    ||(view!=='requests'&&view!=='mentors')||(status!=='all'&&!isMentoringStatus(status))||query===null) {
    return academicReply({error:'Choose a valid campus, status and page.'},400);
  }

  try {
    const scope=await academicScope(workspaceId,'alumni');
    if(scope.failure) return scope.failure;
    const args={
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,
      p_member:scope.memberId,p_campus:campus,p_page:Number(page),
    };
    const {data,error}=view==='requests'
      ?await scope.admin.rpc('academyos_read_alumni_mentoring',{...args,p_status:status})
      :await scope.admin.rpc('academyos_find_alumni_mentors',{...args,p_query:query});
    return error?failure(error):academicReply(data);
  } catch(error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body=await request.json().catch(()=>null);
  const {workspaceId,campusId,id,revision,status,mentorId,details}=body??{};
  const requester=alumniText(body?.requester,120,true),topic=alumniText(body?.topic,160,true);
  if(!uuid(workspaceId)||!alumniCampus(campusId)||!uuid(id)
    ||!Number.isInteger(revision)||revision<0||revision>=2147483647
    ||!requester||!topic||typeof details!=='string'||details.length>1000
    ||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(details)
    ||!isMentoringStatus(status)||(mentorId!==null&&!uuid(mentorId))) {
    return academicReply({error:'Check the campus, requester, topic and status.'},400);
  }
  if((status==='requested'&&mentorId!==null)||(['matched','in_progress','completed'].includes(status)&&mentorId===null)) {
    return academicReply({error:'Select a mentor before setting this status.'},400);
  }

  try {
    const scope=await academicScope(workspaceId,'alumni');
    if(scope.failure) return scope.failure;
    const {error}=await scope.admin.rpc('academyos_save_alumni_mentoring',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campusId,
      p_id:id,p_expected:revision,p_requester:requester,p_topic:topic,p_details:details.trim(),p_status:status,p_mentor:mentorId,
    });
    return error?failure(error):academicReply({saved:true});
  } catch(error) {
    return failure(error);
  }
}
