import 'server-only';
import { NextResponse } from 'next/server';
import { adminSupabase } from '@/server/supabase/admin';
import { serverSupabase } from '@/server/supabase/server';
import { staffMembership } from './staff';
import { withConfiguration } from './workspace-config';
import { periodLabels, periodTeacherSubjects, type TimetablePeriod } from '@/features/academics/lib/academic-timetable';
import type { WorkspaceRoleConfiguration } from '@/features/people/lib/workspace-roles';
import {facilitiesRole} from '@/features/facilities/lib/facilities';
import {sportsRole} from '@/features/sports/lib/sports-pe';
import {transportRole} from '@/features/transport/lib/transport';
import {hrRole} from '@/features/hr/lib/hr';
import {medicalRole} from '@/features/medical/lib/medical-room';
import {counsellorRole} from '@/features/counselling/lib/counselling';
import {safeguardingLeadRole} from '@/features/counselling/lib/safeguarding';
import {schoolItRole} from '@/features/it/lib/school-it';
import {hostelRole} from '@/features/hostel/lib/hostel';
import {canteenRole} from '@/features/canteen/lib/canteen';
import {alumniRole} from '@/features/alumni/lib/alumni-outreach';
import {uniformBookStoreRole} from '@/features/store/lib/uniform-book-store';

export const academicReply = (body: unknown, status = 200) => NextResponse.json(body, {status,headers:{'Cache-Control':'private, no-store'}});
const periodFields = 'id,class_id,teacher_member_id,cover_teacher_member_id,subject,school_date,starts_at,ends_at,room,revision';
export type PeriodRow = {
  id:string;class_id:string;teacher_member_id:string;subject:string;school_date:string;
  starts_at:string;ends_at:string;room:string;revision:number;cover_teacher_member_id:string|null;
};

export function academicDatabaseError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === '22023' || code === '23514') return academicReply({error:'Check the timetable or attendance details and try again.'},400);
  if (code === 'PGRST202' || code === 'PGRST204' || code === 'PGRST205' || code === '42P01' || code === '42703')
    return academicReply({error:'This school’s timetable and attendance storage is awaiting setup.'},503);
  return academicReply({error:'School timetable and attendance could not be reached. Try again shortly.'},503);
}

export async function academicScope(workspaceId: string, role: 'owner' | 'teacher' | 'office' | 'coverage' | 'principal' | 'director' | 'admissions' | 'examinations' | 'finance' | 'library' | 'labs' | 'performing_arts' | 'sports' | 'facilities' | 'transport' | 'hr' | 'medical' | 'counsellor' | 'safeguarding' | 'school_it' | 'hostel' | 'canteen' | 'uniform_book_store' | 'alumni' | 'staff') {
  const client = await serverSupabase();
  const {data:{user},error:authError} = await client.auth.getUser();
  if (authError || !user?.email_confirmed_at)
    return {failure:academicReply({error:'Sign in with a verified school account.'},401)};
  const admin = adminSupabase();
  if (role === 'owner') {
    const {data:row,error} = await admin.from('academyos_workspaces').select('id,revision,configuration_hash')
      .eq('id',workspaceId).eq('owner_id',user.id).maybeSingle();
    if (error) throw error;
    const data = row && await withConfiguration(row as {id:string;revision:number;configuration_hash:string|null});
    if (!data) return {failure:academicReply({error:'School Admin access is required.'},403)};
    return {admin,userId:user.id,ownerId:user.id,revision:data.revision as number,state:data.configuration as WorkspaceRoleConfiguration,memberId:undefined,teacherId:undefined};
  }
  const allowedRoles = role === 'staff' ? undefined : role === 'school_it' ? [schoolItRole] : role === 'hostel' ? [hostelRole] : role === 'canteen' ? [canteenRole] : role === 'alumni' ? [alumniRole] : role === 'uniform_book_store' ? [uniformBookStoreRole] : role === 'hr' ? [hrRole] : role === 'medical' ? [medicalRole] : role === 'counsellor' ? [counsellorRole] : role === 'safeguarding' ? [safeguardingLeadRole] : role === 'teacher' ? ['Teacher'] : role === 'office' ? ['Front office']
    : role === 'principal' ? ['Principal'] : role === 'director' ? ['Director'] : role === 'admissions' ? ['Admissions','Front office'] : role === 'examinations' ? ['Examinations']
    : role === 'finance' ? ['Finance'] : role === 'library' ? ['Library'] : role === 'labs' ? ['Science Labs']
    : role === 'performing_arts' ? ['Performing Arts'] : role === 'sports' ? [sportsRole] : role === 'facilities' ? [facilitiesRole] : role === 'transport' ? [transportRole] : ['Front office','Director'];
  const access = await staffMembership(user.id,undefined,workspaceId,{email:user.email,allowedRoles});
  if (!access) return {failure:academicReply({error:role==='teacher'
    ? 'An active Teacher assignment in this school is required.'
    : role === 'principal' ? 'An active Principal assignment in this school is required.'
    : role === 'director' ? 'An active Director assignment in this school is required.'
    : role === 'admissions' ? 'An active Admissions or Front office assignment in this school is required.'
    : role === 'examinations' ? 'An active Examinations assignment is required.'
    : role === 'finance' ? 'An active Finance assignment in this school is required.'
    : role === 'library' ? 'An active Library assignment in this school is required.'
    : role === 'labs' ? 'An active Science Labs assignment in this school is required.'
    : role === 'performing_arts' ? 'An active Performing Arts assignment in this school is required.'
    : role === 'sports' ? 'An active Sports & PE assignment in this school is required.'
    : role === 'transport' ? 'An active Transport assignment in this school is required.'
    : role === 'hr' ? 'An active HR assignment in this school is required.'
    : role === 'counsellor' ? 'An active Counsellor assignment in this school is required.'
    : role === 'safeguarding' ? 'An active Safeguarding Lead assignment in this school is required.'
    : role === 'medical' ? 'An active Medical Room assignment in this school is required.'
    : role === 'school_it' ? 'An active School IT assignment in this school is required.'
    : role === 'hostel' ? 'An active Hostel & meals assignment in this school is required.'
    : role === 'canteen' ? 'An active Canteen assignment in this school is required.'
    : role === 'alumni' ? 'An active Alumni & Outreach assignment in this school is required.'
    : role === 'uniform_book_store' ? 'An active Uniform & Book Store assignment in this school is required.'
    : role === 'staff' ? 'An active staff assignment in this school is required.'
    : role === 'facilities' ? 'An active Facilities & Stores assignment in this school is required.'
    : 'An active Front office or Director assignment in this school is required.'},403)};
  return {
    admin,userId:user.id,ownerId:access.workspace.owner_id,revision:access.workspace.revision,state:access.state,
    memberId:access.member.id,teacherId:role==='teacher'?access.member.id:undefined,staffRole:access.role,
  };
}

export type AcademicScope = Extract<Awaited<ReturnType<typeof academicScope>>, {state: WorkspaceRoleConfiguration}>;

export function periodView(row: PeriodRow, state: WorkspaceRoleConfiguration): TimetablePeriod {
  const cover = row.cover_teacher_member_id;
  return {
    id:row.id,revision:row.revision,classId:row.class_id,teacherId:row.teacher_member_id,
    date:row.school_date,subject:row.subject,room:row.room,startsAt:row.starts_at.slice(0,5),
    endsAt:row.ends_at.slice(0,5),...periodLabels(state,row.class_id,row.teacher_member_id),
    ...(cover ? {cover:{teacherId:cover,teacherName:periodLabels(state,row.class_id,cover).teacherName}} : {}),
  };
}

export function canTeachPeriod(state:WorkspaceRoleConfiguration,row:PeriodRow,teacherId:string) {
  if (row.cover_teacher_member_id) {
    return row.cover_teacher_member_id === teacherId && (state.classes?.some(item=>item.id===row.class_id) ?? false);
  }
  return row.teacher_member_id === teacherId && periodTeacherSubjects(state,row.class_id,teacherId).includes(row.subject);
}

export async function readPeriods(scope: AcademicScope, workspaceId: string, from: string, through: string, onlyCover=false) {
  let query = scope.admin.from('academyos_timetable_periods').select(periodFields)
    .eq('workspace_id',workspaceId).gte('school_date',from).lte('school_date',through)
    .order('school_date').order('starts_at').order('id');
  if (onlyCover) query = query.not('cover_teacher_member_id','is',null);
  // Member IDs come from saved roster records. Escape PostgREST filter values for older IDs.
  if (scope.teacherId) {
    const escaped = '"' + scope.teacherId.replace(/["\\]/g,character=>'\\'+character) + '"';
    query = query.or('teacher_member_id.eq.'+escaped+',cover_teacher_member_id.eq.'+escaped);
  }
  const {data,error} = await query;
  if (error) throw error;
  return (data ?? []).filter(row => !scope.teacherId ||
    canTeachPeriod(scope.state,row,scope.teacherId))
    .map(row => periodView(row,scope.state));
}

export async function assignedPeriod(scope: AcademicScope, workspaceId: string, periodId: string) {
  if (!scope.teacherId) return null;
  const {data,error} = await scope.admin.from('academyos_timetable_periods').select(periodFields)
    .eq('id',periodId).eq('workspace_id',workspaceId).maybeSingle();
  if (error) throw error;
  return data && canTeachPeriod(scope.state,data,scope.teacherId) ? data : null;
}
