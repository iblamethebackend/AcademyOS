import type {NextRequest} from 'next/server';
import type {User} from '@supabase/supabase-js';
import {academicReply} from '@/server/tenancy/academic-scope';
import {adminSupabase} from '@/server/supabase/admin';
import {serverSupabase} from '@/server/supabase/server';
import {staffMembership} from '@/server/tenancy/staff';
import {familyStorageMissing,readFamilyLinks} from '@/server/tenancy/family-access';
import {verifiedAccountEmail} from '@/features/account/server/account-onboarding';
import {familyEmail} from '@/features/family-portal/lib/family-portals';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

// Change feed for open dashboards: which of this school's tables changed since the caller's cursor.
// The school comes from the caller's verified membership (owner, staff, director, teacher) or accepted family link;
// a client-supplied id is only used to pick among schools the caller already belongs to.
// Events carry table names only, never row data.

const verifiedFor = 60_000;
const memberships = new Map<string,{workspaceId:string;until:number}>();

async function ownerOrStaff(user:User,workspaceId:string) {
  if (!user.email_confirmed_at) return false;
  const [owned,staff] = await Promise.all([
    adminSupabase().from('academyos_workspaces').select('id').eq('id',workspaceId).eq('owner_id',user.id).maybeSingle(),
    staffMembership(user.id,undefined,workspaceId,{email:user.email}).catch(()=>null),
  ]);
  if (owned.error) throw owned.error;
  return Boolean(owned.data) || Boolean(staff);
}

async function familyWorkspace(user:User,link:string) {
  if (!familyEmail(verifiedAccountEmail(user))) return null;
  const links = await readFamilyLinks(user,link).catch(error=>{if (familyStorageMissing(error)) return []; throw error;});
  const access = links[0];
  return access?.choice.student && access.link.user_id===user.id ? access.link.workspace_id : null;
}

async function resolveWorkspace(user:User,scope:{workspace?:string;link?:string}) {
  const key = user.id+':'+(scope.workspace ? 'w:'+scope.workspace : 'l:'+scope.link);
  const cached = memberships.get(key);
  if (cached && cached.until>Date.now()) return cached.workspaceId;
  const workspaceId = scope.workspace ? (await ownerOrStaff(user,scope.workspace) ? scope.workspace : null)
    : await familyWorkspace(user,scope.link!);
  if (!workspaceId) { memberships.delete(key); return null; }
  if (memberships.size>5000) memberships.clear();
  memberships.set(key,{workspaceId,until:Date.now()+verifiedFor});
  return workspaceId;
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspace = params.get('workspace') ?? undefined, link = params.get('link') ?? undefined;
  const sinceText = params.get('since');
  if ((!workspace)===(!link) || (workspace && !workspaceIdPattern.test(workspace)) || (link && !workspaceIdPattern.test(link)))
    return academicReply({error:'Choose a school or student link.'},400);
  if (sinceText!==null && !/^\d{1,15}$/.test(sinceText)) return academicReply({error:'Invalid change cursor.'},400);
  try {
    const {data:{user},error} = await (await serverSupabase()).auth.getUser();
    if (error || !user) return academicReply({error:'Sign in to continue.'},401);
    const workspaceId = await resolveWorkspace(user,{workspace,link});
    if (!workspaceId) return academicReply({error:'You do not have access to this school.'},403);
    const events = adminSupabase().from('academyos_workspace_events');
    if (sinceText===null) {
      const {data,error:readError} = await events.select('id').eq('workspace_id',workspaceId).order('id',{ascending:false}).limit(1);
      if (readError) throw readError;
      return academicReply({cursor:Number(data?.[0]?.id ?? 0),sources:[],events:[]});
    }
    const since = Number(sinceText);
    // Also return the last 15 seconds so a write that committed after a newer id is still delivered; clients skip ids they have seen.
    const recent = new Date(Date.now()-15_000).toISOString();
    const {data,error:readError} = await events.select('id,source').eq('workspace_id',workspaceId)
      .or(`id.gt.${since},at.gt.${recent}`).order('id').limit(500);
    if (readError) throw readError;
    const rows = (data ?? []).map(row=>({id:Number(row.id),source:row.source as string}));
    const cursor = Math.max(since,...rows.map(row=>row.id));
    return academicReply({cursor,sources:[...new Set(rows.filter(row=>row.id>since).map(row=>row.source))],events:rows});
  } catch (error) {
    const {code} = (error ?? {}) as {code?:string};
    if (code==='PGRST205' || code==='42P01') return academicReply({cursor:0,sources:[],events:[],unavailable:true});
    return academicReply({error:'School changes could not be checked. Try again shortly.'},503);
  }
}
