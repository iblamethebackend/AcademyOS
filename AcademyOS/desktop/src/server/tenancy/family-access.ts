import 'server-only';
import type {User} from '@supabase/supabase-js';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {familyEligible,familyEmail,type FamilyChoice,type FamilyRole} from '@/features/family-portal/lib/family-portals';
import type {WorkspaceRoleConfiguration} from '@/features/people/lib/workspace-roles';
import {adminSupabase} from '@/server/supabase/admin';
import {readConfigurationFields,withConfigurations} from './workspace-config';

type FamilyLinkRow = {
  id:string; workspace_id:string; student_id:string; role:FamilyRole; email:string; user_id:string | null; accepted_at:string | null;
};
const fields = 'id,workspace_id,student_id,role,email,user_id,accepted_at';

export function familyStorageMissing(error:unknown) {
  const {code} = (error ?? {}) as {code?:string};
  return code==='PGRST202' || code==='PGRST205' || code==='42P01';
}

function availableLinks(user:User) {
  return adminSupabase().from('academyos_visible_family_links').select(fields)
    .eq('email',familyEmail(user.email)).is('revoked_at',null)
    .or('accepted_at.is.null,user_id.eq.'+user.id);
}

export async function hasFamilyAccess(user:User) {
  if (!user.email_confirmed_at || !familyEmail(user.email)) return false;
  const {data,error} = await availableLinks(user).limit(1);
  if (error) {
    if (familyStorageMissing(error)) return false;
    throw error;
  }
  return Boolean(data?.length);
}

type SchoolRow = {id:string;school_name:string;revision:number;configuration_hash?:string|null;configuration?:unknown};

export async function readFamilyLinks(user:User,id?:string) {
  // One round trip: the links with their school (the view keeps the workspace foreign key).
  const {data,error} = await readConfigurationFields(field=>{
    const query = adminSupabase().from('academyos_visible_family_links')
      .select(fields+',school:academyos_workspaces(id,school_name,revision,'+field+')')
      .eq('email',familyEmail(user.email)).is('revoked_at',null)
      .or('accepted_at.is.null,user_id.eq.'+user.id);
    return id ? query.eq('id',id) : query.order('approved_at').order('id').limit(100);
  });
  if (error) throw error;
  const rows = (data ?? []) as unknown as (FamilyLinkRow & {school:SchoolRow|SchoolRow[]|null})[];
  const byId = new Map<string,SchoolRow>();
  const links: FamilyLinkRow[] = rows.filter(link=>
    (link.accepted_at===null && link.user_id===null) || (link.accepted_at!==null && link.user_id===user.id))
    .map(({school:embedded,...link})=>{
      const school = Array.isArray(embedded) ? embedded[0] : embedded;
      if (school && school.id===link.workspace_id) byId.set(school.id,school);
      return link;
    });
  if (!links.length) return [];
  const schools = await withConfigurations([...byId.values()]);
  byId.clear();
  for (const school of schools) byId.set(school.id,school);
  return links.flatMap(link=>{
    const school = byId.get(link.workspace_id);
    if (!school) return [];
    const state = school.configuration as WorkspaceRoleConfiguration;
    const student = state.students.find(item=>item.id===link.student_id);
    if (!student || !familyEligible(state,student,link.role)) return [];
    const cls = state.classes?.find(item=>item.studentIds?.includes(student.id));
    const campus = cls && state.campuses.find(item=>item.id===cls.campusId);
    const choice: FamilyChoice = {
      id:link.id,role:link.role,school:school.school_name,
      student:link.accepted_at ? {name:student.name,grade:student.grade,className:cls ? schoolClassName(cls) : '',campus:campus?.name ?? ''} : null,
    };
    return [{link,state,classId:cls?.id ?? null,revision:school.revision as number,choice}];
  });
}
