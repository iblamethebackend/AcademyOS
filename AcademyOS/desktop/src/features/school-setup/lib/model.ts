import {departmentStaffRole,type BookingResource,type CustomTools,type PipelineStage} from '@/features/custom-department/lib/custom-department';
import {facilitiesRole} from '@/features/facilities/lib/facilities';
import {sportsRole} from '@/features/sports/lib/sports-pe';
import {medicalRole} from '@/features/medical/lib/medical-room';
import {counsellorRole} from '@/features/counselling/lib/counselling';
import {schoolItRole} from '@/features/it/lib/school-it';
import {hostelRole} from '@/features/hostel/lib/hostel';
import {canteenRole} from '@/features/canteen/lib/canteen';
import {alumniRole} from '@/features/alumni/lib/alumni-outreach';
import {uniformBookStoreRole} from '@/features/store/lib/uniform-book-store';
import type {ParentTeacherReplyHours} from '@/features/communications/lib/parent-teacher-messages';
import type {SchoolAchievement} from './school-achievements';
import type {StaffTask,TaskAttachment} from '@/features/staff-shell/lib/staff-tasks';
import type {DepartmentRecord} from './department-workspaces';
import type {AdditionalWorkspaceRole} from '@/features/people/lib/workspace-roles';
export const sections=[{id:'overview',label:'Getting started',icon:'grid',description:'Your school, coming together.'},{id:'school',label:'School & campuses',icon:'school',description:'A place to call your own.'},{id:'academics',label:'Academic foundations',icon:'book',description:'Give your year a thoughtful start.'},{id:'people',label:'People & imports',icon:'people',description:'A school is made of its people.'},{id:'branding',label:'Appearance & portals',icon:'palette',description:'Make every detail feel like you.'},{id:'launch',label:'Launch readiness',icon:'spark',description:'A confident first day.'},{id:'lifecycle',label:'Workspace settings',icon:'settings',description:'Your workspace, on your terms.'}];
export const roles=['Director','Principal','School leader','Campus in-charge','Teacher','Admissions','Student office','Academics','Examinations','Finance','HR','Communications','Transport','Library','Science Labs','Performing Arts',sportsRole,facilitiesRole,'Inventory',medicalRole,counsellorRole,'Health & wellbeing','Front office',hostelRole,schoolItRole,canteenRole,uniformBookStoreRole,alumniRole,departmentStaffRole];
export type Campus={id:string;name:string;city:string;code:string;address?:string;phone?:string;email?:string;inChargeId?:string;staffIds?:string[];studentIds?:string[];photo?:TaskAttachment;photos?:TaskAttachment[];logo?:TaskAttachment};
export type Department={id:string;name:string;description:string;templateId?:string;customTools?:CustomTools;bookingResources?:BookingResource[];pipelineStages?:PipelineStage[];requestApproverIds?:string[]};
export type SubjectTeacher={memberId:string;subject:string};
export type SchoolClass={
 id:string;grade:string;section:string;stream?:string;room?:string;campusId?:string;
 classTeacherId?:string;subjectTeachers?:SubjectTeacher[];studentIds:string[];
 seatCapacity?:number;rteReservedSeats?:number;rteStudentIds?:string[];
};
export type Member={departmentId?:string;id:string;name:string;email:string;role:string;photo?:TaskAttachment;additionalRoles?:AdditionalWorkspaceRole[];status:'Active'|'Invited'|'Revoked'};
export type Student={id:string;name:string;admissionNo:string;grade:string};
export type School={name:string;legalName:string;slug:string;email:string;phone:string;board:string;timezone:string;language:string;address:string};
export type Academic={name:string;start:string;end:string;grades:string[];subjects:string[];week:string[];holidays:{id:string;name:string;date:string}[]};
export type Brand={logo?:TaskAttachment;color:string;initials:string;dateFormat:string;numberFormat:string;receiptPrefix:string;reportPrefix:string;parentPortal:boolean;studentPortal:boolean;studentPortalMinGrade?:number};
export type State={version:1;parentTeacherReplyHours?:ParentTeacherReplyHours|null;departmentRecords?:DepartmentRecord[];achievements?:SchoolAchievement[];staffTasks?:StaffTask[];departments?:Department[];classes?:SchoolClass[];school:School;campuses:Campus[];academic:Academic;members:Member[];students:Student[];brand:Brand;completed:string[];checks:string[];domain:string;domainVerified:boolean;activated:boolean;pause:boolean;deletionScheduled:boolean;retentionHold:boolean;activity:{id:string;text:string}[]};
export const initialState:State={version:1,school:{name:'Greenfield School',legalName:'Greenfield Education Society',slug:'greenfield',email:'office@greenfield.example',phone:'+91 98765 43210',board:'CBSE',timezone:'Asia/Kolkata',language:'English',address:'42, Lake Road, Bengaluru, Karnataka'},campuses:[{id:'c1',name:'Main campus',city:'Bengaluru',code:'MAIN'},{id:'c2',name:'North campus',city:'Bengaluru',code:'NORTH'}],academic:{name:'2026–27',start:'2026-06-01',end:'2027-03-31',grades:['Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6'],subjects:['English','Mathematics','Science','Social Studies'],week:['Mon','Tue','Wed','Thu','Fri'],holidays:[{id:'h1',name:'Winter break begins',date:'2026-12-24'}]},members:[{id:'m3',name:'Arjun Rao',email:'arjun@greenfield.example',role:'Finance',status:'Invited'}],students:[{id:'s1',name:'Aarav Mehta',admissionNo:'GF-001',grade:'Grade 6'},{id:'s2',name:'Anika Patel',admissionNo:'GF-002',grade:'Grade 3'}],brand:{color:'#28654f',initials:'GF',dateFormat:'DD MMM YYYY',numberFormat:'Indian (1,00,000)',receiptPrefix:'RCPT',reportPrefix:'RPT',parentPortal:true,studentPortal:true},completed:['school'],checks:[],domain:'',domainVerified:false,activated:false,pause:false,deletionScheduled:false,retentionHold:false,activity:[{id:'a1',text:'School profile prepared'},{id:'a2',text:'Main campus and North campus added'},{id:'a3',text:'2026–27 academic year drafted'}]};
export const setupSteps=sections.filter(s=>['school','academics','people','branding'].includes(s.id));
export const readiness=[{id:'rosters',title:'Review your school rosters',detail:'Confirm the staff and student preview records.',dependency:'people'},{id:'sender',title:'Check your school sender',detail:'Preview a message from your school office.',dependency:'school'},{id:'fees',title:'Review a sample fee receipt',detail:'Confirm your branding and document prefix.',dependency:'branding'},{id:'backup',title:'Check the export backup',detail:'Review a local snapshot of your workspace.',dependency:'academics'},{id:'family',title:'Preview the family welcome',detail:'Check the parent experience before launch.',dependency:'branding'}];
export function canLaunch(s:State){return setupSteps.every(x=>s.completed.includes(x.id))&&readiness.every(x=>s.checks.includes(x.id))&&!s.pause&&!s.deletionScheduled}
export function slugValid(slug:string){return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&slug.length>=3&&slug.length<=40}
export function id(){return crypto.randomUUID()}
export function download(name:string,data:BlobPart,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
