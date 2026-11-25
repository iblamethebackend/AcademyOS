import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/lib/academic-timetable';
import {isSameOrigin} from '@/lib/request-origin';
import {schoolDate} from '@/lib/staff-tasks';
import {academicReply,academicScope} from '@/lib/supabase/academic-timetable';
import {familyStorageMissing} from '@/lib/supabase/family-access';
import {workspaceIdPattern} from '@/lib/workspace-roles';

function failure(error:unknown) {
  if (familyStorageMissing(error)) return academicReply({error:'Family notices are waiting for the school database update.'},503);
  return academicReply({error:'Family notices could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
  if (!workspaceIdPattern.test(workspaceId)) return academicReply({error:'Choose a valid school.'},400);
  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    const {data,error} = await scope.admin.from('academyos_family_notices').select('id,title,body,published_at')
      .eq('workspace_id',workspaceId).is('withdrawn_at',null).order('published_at',{ascending:false}).order('id',{ascending:false}).limit(20);
    if (error) throw error;
    const zone = academicTimezone(scope.state);
    return academicReply({notices:(data ?? []).map(({id,title,body,published_at})=>({
      id,title,body,date:schoolDate(zone,new Date(published_at)),
    }))});
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const values = await request.json().catch(()=>null);
  const {workspaceId,id,action} = values ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' || !workspaceIdPattern.test(id) ||
      (action!=='publish' && action!=='withdraw')) return academicReply({error:'Choose a valid school notice.'},400);
  try {
    const scope = await academicScope(workspaceId,'director');
    if (scope.failure) return scope.failure;
    if (action==='withdraw') {
      const {error} = await scope.admin.from('academyos_family_notices').update({withdrawn_at:new Date().toISOString()})
        .eq('workspace_id',workspaceId).eq('id',id).is('withdrawn_at',null);
      return error ? failure(error) : academicReply({saved:true});
    }
    const title = typeof values.title==='string' ? values.title.trim() : '';
    const body = typeof values.body==='string' ? values.body.trim() : '';
    if (title.length<3 || title.length>120 || !body || body.length>2000 || title.includes('\0') || body.includes('\0'))
      return academicReply({error:'Enter a notice title and message.'},400);
    const {error} = await scope.admin.from('academyos_family_notices')
      .upsert({id,workspace_id:workspaceId,title,body,published_by:scope.userId},{onConflict:'id',ignoreDuplicates:true});
    return error ? failure(error) : academicReply({saved:true});
  } catch (error) {
    return failure(error);
  }
}
