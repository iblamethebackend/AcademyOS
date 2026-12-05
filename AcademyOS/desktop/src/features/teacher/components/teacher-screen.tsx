'use client';
import dynamic from 'next/dynamic';
import {usePathname} from 'next/navigation';
import {connectedTeacherPages} from '@/features/teacher/lib/model';
import type {ClassId,ConnectedTeacherPageId} from '@/features/teacher/lib/model';
import {useTeacher} from './teacher-context';
import {ConnectedTeacherScreen} from './connected-teacher-screen';
import {TeacherLoading} from './teacher-ui';
const Today=dynamic(()=>import('./teacher-overview').then(module=>module.TeacherToday),{loading:()=> <TeacherLoading/>});
const Classes=dynamic(()=>import('./teacher-overview').then(module=>module.TeacherClasses),{loading:()=> <TeacherLoading/>});
const Timetable=dynamic(()=>import('./teacher-timetable').then(module=>module.TeacherTimetable),{loading:()=> <TeacherLoading/>});
const Attendance=dynamic(()=>import('./teacher-attendance').then(module=>module.TeacherAttendance),{loading:()=> <TeacherLoading/>});
const Lessons=dynamic(()=>import('./teacher-learning').then(module=>module.TeacherLessons),{loading:()=> <TeacherLoading/>});
const Assignments=dynamic(()=>import('./teacher-assignments').then(module=>module.TeacherAssignments),{loading:()=> <TeacherLoading/>});
const Assessments=dynamic(()=>import('./teacher-assessments').then(module=>module.TeacherAssessments),{loading:()=> <TeacherLoading/>});
const Inbox=dynamic(()=>import('./teacher-inbox').then(module=>module.TeacherInbox),{loading:()=> <TeacherLoading/>});
const Work=dynamic(()=>import('./teacher-work').then(module=>module.TeacherWork),{loading:()=> <TeacherLoading/>});
export function TeacherScreen({screen,initialClass}:{screen:ConnectedTeacherPageId;initialClass?:ClassId}){
 const {account}=useTeacher();
 const path=usePathname();
 if(account)return <ConnectedTeacherScreen account={account} screen={connectedTeacherPages.find(page=>page.path===path)?.id??screen}/>;
 switch(screen){case 'classes':return <Classes key={initialClass} initialClass={initialClass}/>;case 'timetable':return <Timetable/>;case 'attendance':return <Attendance key={initialClass} initialClass={initialClass}/>;case 'lessons':return <Lessons key={initialClass} initialClass={initialClass}/>;case 'assignments':return <Assignments key={initialClass} initialClass={initialClass}/>;case 'assessments':return <Assessments key={initialClass} initialClass={initialClass}/>;case 'inbox':return <Inbox/>;case 'work':return <Work/>;default:return <Today/>}
}
