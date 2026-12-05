import type {NextRequest} from 'next/server';
import {periodTeacherSubjects} from '@/features/academics/lib/academic-timetable';
import {schoolClassName} from '@/features/school-setup/lib/classes';
import {lessonYear,type SyllabusCoverage} from '@/features/academics/lib/lesson-planner';
import {academicScope} from '@/server/tenancy/academic-scope';
import {lessonDatabaseError} from '@/features/academics/server/lesson-planner';
import {workspaceIdPattern} from '@/shared/lib/ids';
import {academicReply} from '@/server/http/reply';

type CoverageRow = {member_id:string;class_id:string;subject:string;total:number;covered:number};

export async function GET(request:NextRequest) {
  const workspace = request.nextUrl.searchParams.get('workspaceId')??'';
  if (!workspaceIdPattern.test(workspace)) return academicReply({error:'Choose a valid school.'},400);
  try {
    const access = await academicScope(workspace,'director');
    if (access.failure) return access.failure;
    const year = lessonYear(access.state.academic);
    if (!year) return academicReply({year:null,rows:[]});
    const {data,error} = await access.admin.rpc('academyos_syllabus_coverage',{
      p_workspace:workspace,p_revision:access.revision,p_year:year.start,
    });
    if (error) throw error;
    if (!data) return academicReply({error:'School setup changed. Reload syllabus coverage.'},409);
    const members = new Map(access.state.members.filter(member=>member.status==='Active').map(member=>[member.id,member.name]));
    const classes = new Map((access.state.classes??[]).map(item=>[item.id,item]));
    const rows:SyllabusCoverage[] = [];
    for (const item of data as CoverageRow[]) {
      const teacher = members.get(item.member_id);
      const schoolClass = classes.get(item.class_id);
      if (!teacher || !schoolClass || !periodTeacherSubjects(access.state,item.class_id,item.member_id).includes(item.subject)) continue;
      rows.push({teacherId:item.member_id,classId:item.class_id,teacher,className:schoolClassName(schoolClass),campusId:schoolClass.campusId??null,subject:item.subject,total:item.total,covered:item.covered});
    }
    rows.sort((a,b)=>a.teacher.localeCompare(b.teacher)||a.className.localeCompare(b.className)||a.subject.localeCompare(b.subject));
    return academicReply({year:year.name,rows});
  } catch (error) {
    return lessonDatabaseError(error);
  }
}
