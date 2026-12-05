'use client';

import {useState,type ComponentType,type ReactNode} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {ApprovalsInbox} from '@/features/communications/components/approvals-inbox';
import {CounsellingDashboard} from '@/features/counselling/components/counselling-dashboard';
import {CounsellingLeadershipTrends} from '@/features/counselling/components/counselling-leadership-trends';
import {DepartmentNoticeInbox} from '@/features/communications/components/department-notice-inbox';
import {ExamDatesheets} from '@/features/exams/components/exam-datesheets';
import {FinanceLedger} from '@/features/finance/components/fee-ledger';
import {ProductPreview} from '@/features/site/components/landing/product-preview';
import {LibraryCirculation} from '@/features/library/components/library-circulation';
import {OfficeVisitorLog} from '@/features/front-office/components/office-visitor-log';
import {PerformingArtsRehearsals} from '@/features/arts/components/performing-arts-rehearsals';
import {SchoolCalendar} from '@/features/academics/components/school-calendar';
import {SchoolIt} from '@/features/it/components/school-it';
import {ScienceLabs} from '@/features/labs/components/science-labs';
import {SportsBoard} from '@/features/sports/components/sports-pe';
import {StaffWorkspaceFrame} from '@/features/staff-shell/components/staff-workspace-frame';
import {TransportRegister} from '@/features/transport/components/transport-register';
import {WorkspaceTimetable} from '@/features/academics/components/workspace-timetable';
import {SampleAcademicContext} from '@/shared/hooks/use-academic-resource';
import {AppSection,InsetList,InsetRow} from '@/shared/ui/workspace-data';
import {type DashboardScreen,previewHref} from './model';
import {PreviewRolePicker} from './preview-navigation';
import {createSampleAcademicSource} from './sample-registers';
import {sampleCampuses,sampleSchool,sampleWorkspace} from './sample-school';
import {AccessPreview,FamilyPreview,SampleSetupProvider,SchoolAdminPreview,TeacherPreview} from './special-previews';
import {WorkspaceSummary} from './workspace-summary';
import './role-dashboard.css';

const AdmissionsBoard=dynamic(()=>import('@/features/admissions/components/admissions-board').then(module=>module.AdmissionsBoard));
const AdmissionsOverview=dynamic(()=>import('@/features/admissions/components/admissions-board').then(module=>module.AdmissionsOverview));
const DirectorFacilities=dynamic(()=>import('@/features/facilities/components/facilities').then(module=>module.DirectorFacilities));
const FacilitiesOrders=dynamic(()=>import('@/features/facilities/components/facilities').then(module=>module.FacilitiesOrders));
const MedicalRoom=dynamic(()=>import('@/features/medical/components/medical-room').then(module=>module.MedicalRoom));
const MedicalRoomSummary=dynamic(()=>import('@/features/medical/components/medical-room').then(module=>module.MedicalRoomSummary));
const HrRegister=dynamic(()=>import('@/features/hr/components/staff-hr').then(module=>module.HrRegister));
const StaffLeave=dynamic(()=>import('@/features/hr/components/staff-hr').then(module=>module.StaffLeave));

type Register = {id:string;label:string;icon:string;Panel:ComponentType<{workspaceId:string}>};
type StaffPreview = {role:string;title?:string;description:string;registers:Register[];overviewInRegister?:boolean;leadership?:boolean};

const register = (id:string,label:string,icon:string,Panel:Register['Panel']):Register => ({id,label,icon,Panel});
const workspaceTimetable=register('staff-timetable','School timetable','calendar',()=> <div id="staff-timetable">
  <AppSection title="School timetable" variant="plain"><SampleSetupProvider><WorkspaceTimetable/></SampleSetupProvider></AppSection>
</div>);
const approvals=register('approvals-inbox','Approvals inbox','check',({workspaceId})=><ApprovalsInbox workspaceId={workspaceId} view="principal"/>);
const admissions=register('staff-admissions','Admissions','addperson',AdmissionsBoard);
const visits=register('medical-room-summary','Medical Room activity','shield',({workspaceId})=><MedicalRoomSummary workspaceId={workspaceId} audience="principal"/>);
const counselling=register('counselling-leadership-trends','Counselling trends','chat',({workspaceId})=><CounsellingLeadershipTrends workspaceId={workspaceId} audience="principal"/>);
const exams=register('exam-datesheets','Exam datesheets','calendar',ExamDatesheets);
const calendar=register('school-calendar','School calendar','calendar',SchoolCalendar);
const facilities=register('facilities-orders','Maintenance work orders','building',({workspaceId})=><FacilitiesOrders workspaceId={workspaceId} view="facilities"/>);
const departmentNotices=register('department-notices','Department notices','file',DepartmentNoticeInbox);

const staffPreviews: Record<string,StaffPreview> = {
  principal:{role:'Principal',title:'Principal workspace',description:'Review campus approvals, activity and student support.',registers:[approvals,visits,counselling,calendar]},
  'school-office':{role:'Front office',title:'Front Office workspace',description:'Manage visitors and campus services.',registers:[
    register('staff-visitors','Visitor log','people',OfficeVisitorLog),departmentNotices,calendar]},
  'academic-head':{role:'Academics',title:'Academic overview',description:'Review the timetable, datesheets and academic calendar.',registers:[workspaceTimetable,exams,calendar]},
  'operations-head':{role:'Operations',title:'Campus operations',description:'Review maintenance across campuses and follow up on assigned work.',registers:[
    register('sample-facilities-summary','Facilities activity','building',({workspaceId})=><div id="sample-facilities-summary"><DirectorFacilities workspaceId={workspaceId}/></div>),facilities,calendar]},
  admissions:{role:'Admissions',description:'Follow new enquiries and applications through enrolment.',registers:[admissions,departmentNotices]},
  timetable:{role:'Academics',title:'School timetable',description:'Schedule periods for classes and their assigned teachers.',registers:[workspaceTimetable,calendar]},
  exams:{role:'Examinations',description:'Schedule and publish exam datesheets for assigned campuses.',registers:[exams,calendar]},
  finance:{role:'Finance',description:'Review student fee statements, receipts and balances.',registers:[register('staff-fees','Fee ledger','coins',FinanceLedger),departmentNotices]},
  hr:{role:'HR',title:'HR workspace',description:'Maintain staff records and track leave requests.',registers:[
    register('hr-register','Staff register','people',HrRegister),
    register('hr-leave','Staff leave','calendar',({workspaceId})=><StaffLeave workspaceId={workspaceId} view="hr_history"/>)]},
  library:{role:'Library',description:'Find titles, track loans and manage copies.',registers:[register('library-circulation','Library circulation','book',LibraryCirculation),departmentNotices]},
  transport:{role:'Transport',description:'Manage the vehicle, driver and route registers at assigned campuses.',registers:[
    register('transport-register','Transport registers','building',TransportRegister),departmentNotices]},
  facilities:{role:'Facilities & Stores',description:'Track and assign maintenance work at your campuses.',registers:[facilities,departmentNotices]},
  communications:{role:'Communications',description:'Read and acknowledge assigned notices and review the school calendar.',registers:[departmentNotices,calendar]},
  laboratories:{role:'Science Labs',description:'Review practical bookings and equipment at assigned campuses.',registers:[register('science-labs','Science labs','flask',ScienceLabs),calendar]},
  arts:{role:'Performing Arts',description:'Manage rehearsal rooms and book time for student groups.',registers:[
    register('performing-arts-rehearsals','Rehearsal schedule','calendar',PerformingArtsRehearsals),calendar]},
  sports:{role:'Sports & Physical Education',description:'Organise campus teams, fixtures and results.',registers:[register('sports-pe','Teams & fixtures','cap',SportsBoard),calendar]},
  counseling:{role:'Counselling',description:'Review today’s sessions and follow-ups for the sample caseload.',overviewInRegister:true,registers:[register('counselling','Counselling','chat',CounsellingDashboard)]},
  medical:{role:'Medical Room',description:'Review infirmary visits and pending parent callbacks.',overviewInRegister:true,registers:[
    register('medical-room','Medical Room','shield',MedicalRoom),
    register('medical-camps','Vaccination & health camps','calendar',()=>null),
    register('medical-medicine-stock','Medicine stock','grid',()=>null)]},
  it:{role:'IT and Systems',description:'Review helpdesk tickets and device status at assigned campuses.',overviewInRegister:true,registers:[
    register('it-register','Helpdesk, devices & licences','settings',SchoolIt),
    register('it-network-backups','Network and backups','shield',()=>null),
    register('it-computer-labs','Computer-lab bookings','calendar',()=>null),
    register('it-password-reset-requests','Password reset requests','shield',()=>null)]},
  board:{role:'Board',title:'Institutional overview',description:'Explore the aggregate school reports available in leadership workspaces.',leadership:true,registers:[
    register('sample-admissions-overview','Admissions pipeline','chart',({workspaceId})=><div id="sample-admissions-overview"><AdmissionsOverview workspaceId={workspaceId}/></div>),visits,counselling]},
};

function StaffRolePreview({screen,config,actions}:{screen:DashboardScreen;config:StaffPreview;actions:ReactNode}) {
  const anchors=config.registers.map(({id,label,icon})=>({id,label,icon,href:'#'+id}));
  const assignedWork=!config.leadership&&!config.overviewInRegister&&screen.attention.items.length>0;
  if(assignedWork) anchors.push({id:'sample-assigned-work',label:'Assigned work',icon:'file',href:'#sample-assigned-work'});
  return <StaffWorkspaceFrame workspaceId={sampleWorkspace} school={sampleSchool} session="2026–27" name={screen.account} role={config.role}
    previewActions={actions} anchors={anchors}>
    {!config.overviewInRegister&&<WorkspaceSummary context={sampleSchool} title={config.title??config.role+' workspace'} description={config.description}
      action={<a className="button" href={anchors[0].href}>{anchors[0].label}</a>} stats={config.leadership?
        [{label:'Campuses',value:2,note:'School-wide reporting'},{label:'Academic year',value:'2026–27',note:'Term 2'}]:
        [{label:'Assigned campuses',value:sampleCampuses.length,note:sampleCampuses.map(campus=>campus.name).join(', ')},
          {label:'Assigned classes',value:0,note:config.role},{label:'Open tasks',value:screen.attention.items.length,note:'Work awaiting completion',href:assignedWork?'#sample-assigned-work':undefined}]}/>}
    {config.registers.map(({id,Panel})=><Panel key={id} workspaceId={sampleWorkspace}/>)}
    {assignedWork&&<AssignedWork items={screen.attention.items}/>}
    {config.leadership&&<AppSection title="Explore the leadership workspace">
      <Link className="button" href={previewHref('director')}>Open the Director dashboard preview</Link>
    </AppSection>}
  </StaffWorkspaceFrame>;
}

function AssignedWork({items}:{items:string[][]}) {
  const [done,setDone]=useState<string[]>([]);
  return <AppSection id="sample-assigned-work" title="Assigned work">
    <InsetList label="Sample assigned work">{items.map(([title,note])=>
      <InsetRow key={title} title={title} detail={note} value={<label className="preview-task-check">
        <input type="checkbox" checked={done.includes(title)} aria-label={'Complete '+title} onChange={event=>{
          const checked=event.target.checked;
          setDone(current=>checked?[...current,title]:current.filter(item=>item!==title));
        }}/><span>{done.includes(title)?'Complete':'Open'}</span>
      </label>}/>)}</InsetList>
  </AppSection>;
}

export function RoleDashboard({screen}:{screen:DashboardScreen}) {
  const [sample]=useState(createSampleAcademicSource);
  const actions=<PreviewRolePicker current={screen.slug}/>;
  if (screen.slug==='director') return <main className="role-director-preview"><ProductPreview previewActions={actions}/></main>;
  if (screen.slug==='access') return <AccessPreview actions={actions}/>;
  return <SampleAcademicContext.Provider value={sample}>
    {screen.slug==='school-admin'?<SchoolAdminPreview actions={actions}/>:
      screen.slug==='student'||screen.slug==='guardian'?<FamilyPreview actions={actions} student={screen.slug==='student'}/>:
      screen.slug==='class-teacher'||screen.slug==='subject-teacher'?<TeacherPreview actions={actions} classTeacher={screen.slug==='class-teacher'}/>:
      <StaffRolePreview screen={screen} config={staffPreviews[screen.slug]} actions={actions}/>}
  </SampleAcademicContext.Provider>;
}
