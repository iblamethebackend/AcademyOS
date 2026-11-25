import 'server-only';
import { NextResponse } from 'next/server';
import { adminSupabase } from './admin';
import { serverSupabase } from './server';
import { staffMembership } from './staff';
import { periodLabels, periodTeacherSubjects, type TimetablePeriod } from '@/lib/academic-timetable';
import type { WorkspaceRoleConfiguration } from '@/lib/workspace-roles';

export const academicReply = (body: unknown, status = 200) => NextResponse.json(body, {status,headers:{'Cache-Control':'private, no-store'}});
const periodFields = 'id,class_id,teacher_member_id,subject,school_date,starts_at,ends_at,room,revision';
export type PeriodRow = {
  id:string;class_id:string;teacher_member_id:string;subject:string;school_date:string;
  starts_at:string;ends_at:string;room:string;revision:number;
};

export function academicDatabaseError(error: unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code === '40001' && message) return academicReply({error:message},409);
  if (code === '22023' || code === '23514') return academicReply({error:'Check the timetable or attendance details and try again.'},400);
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01')
    return academicReply({error:'This school’s timetable and attendance storage is awaiting setup.'},503);
  return academicReply({error:'School timetable and attendance could not be reached. Try again shortly.'},503);
}

export async function academicScope(workspaceId: string, role: 'owner' | 'teacher') {
  const client = await serverSupabase();
  const {data:{user},error:authError} = await client.auth.getUser();
  if (authError || !user?.email_confirmed_at)
    return {failure:academicReply({error:'Sign in with a verified school account.'},401)};
  const admin = adminSupabase();
  if (role === 'owner') {
    const {data,error} = await admin.from('academyos_workspaces').select('configuration,revision')
      .eq('id',workspaceId).eq('owner_id',user.id).maybeSingle();
    if (error) throw error;
    if (!data) return {failure:academicReply({error:'School Admin access is required.'},403)};
    return {admin,userId:user.id,revision:data.revision as number,state:data.configuration as WorkspaceRoleConfiguration,teacherId:undefined};
  }
  const access = await staffMembership(user.id,undefined,workspaceId,{email:user.email,requiredRole:'Teacher'});
  if (!access) return {failure:academicReply({error:'An active Teacher assignment in this school is required.'},403)};
  return {admin,userId:user.id,revision:access.workspace.revision,state:access.state,teacherId:access.member.id};
}

export type AcademicScope = Extract<Awaited<ReturnType<typeof academicScope>>, {state: WorkspaceRoleConfiguration}>;

export function periodView(row: PeriodRow, state: WorkspaceRoleConfiguration): TimetablePeriod {
  return {
    id:row.id,revision:row.revision,classId:row.class_id,teacherId:row.teacher_member_id,
    date:row.school_date,subject:row.subject,room:row.room,startsAt:row.starts_at.slice(0,5),
    endsAt:row.ends_at.slice(0,5),...periodLabels(state,row.class_id,row.teacher_member_id),
  };
}

export async function readPeriods(scope: AcademicScope, workspaceId: string, from: string, through: string) {
  let query = scope.admin.from('academyos_timetable_periods').select(periodFields)
    .eq('workspace_id',workspaceId).gte('school_date',from).lte('school_date',through)
    .order('school_date').order('starts_at').order('id');
  if (scope.teacherId) query = query.eq('teacher_member_id',scope.teacherId);
  const {data,error} = await query;
  if (error) throw error;
  return (data ?? []).filter(row => !scope.teacherId ||
    periodTeacherSubjects(scope.state,row.class_id,scope.teacherId).includes(row.subject))
    .map(row => periodView(row,scope.state));
}

export async function assignedPeriod(scope: AcademicScope, workspaceId: string, periodId: string) {
  if (!scope.teacherId) return null;
  const {data,error} = await scope.admin.from('academyos_timetable_periods').select(periodFields)
    .eq('id',periodId).eq('workspace_id',workspaceId).eq('teacher_member_id',scope.teacherId).maybeSingle();
  if (error) throw error;
  return data && periodTeacherSubjects(scope.state,data.class_id,scope.teacherId).includes(data.subject) ? data : null;
}
