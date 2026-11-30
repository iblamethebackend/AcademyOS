import type {State,Student} from './model';

export type FamilyRole = 'guardian' | 'student';
export type FamilyStudent = {name: string; grade: string; className: string; campus: string};
export type FamilyChoice = {id:string; role:FamilyRole; school:string; student:FamilyStudent | null};
export type FamilyPeriod = {id:string; subject:string; startsAt:string; endsAt:string; room:string; teacher:string; covered:boolean};
export type FamilyNotice = {id:string; title:string; body:string; date:string};
export type FamilyNoticeReceipt = {readAt:string|null; acknowledgedAt:string|null};
export type FamilyPortalNotice = FamilyNotice & FamilyNoticeReceipt;
export type FamilyNoticeReceiptsView = {
  readCount:number; acknowledgedCount:number; hasMore:boolean; timezone:string;
  receipts:{linkId:string; email:string; role:FamilyRole; studentName:string|null; readAt:string; acknowledgedAt:string|null}[];
};
export const familyNoticeAudienceLabels = {
  school:'Whole school',campus:'Campus',grade:'Grade',section:'Section',group:'Custom group',
} as const;
export type FamilyNoticeAudienceKind = keyof typeof familyNoticeAudienceLabels;
export type FamilyNoticeAudience = {kind:FamilyNoticeAudienceKind; key:string|null; label:string};
export type FamilyNoticeAdminView = {
  audiences:FamilyNoticeAudience[];
  notices:(FamilyNotice & {audienceLabel:string})[];
};
export type FamilyDay = {
  date:string; yearLabel:string;
  attendance:{today:'Present'|'Late'|'Absent'|'Excused'|null; monthOnSite:number; monthRecorded:number; yearOnSite:number; yearRecorded:number};
  periods:FamilyPeriod[];
  homework:{id:string;title:string;subject:string;instructions:string;dueDate:string;
    status:'published'|'closed';progress:'not_received'|'received'|'graded'}[];
  notices:FamilyPortalNotice[];
};
export type FamilyAdminLink = {id:string; email:string; role:FamilyRole; status:'Active' | 'Awaiting acceptance' | 'Account removed'};
export const familyRoleLabels = {guardian:'Parent / guardian',student:'Student'};

export function familyEmail(value: unknown) {
  const email = typeof value==='string' ? value.trim().toLowerCase() : '';
  return email.length<=254 && !email.includes('\0') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

export function familyRole(value:unknown):value is FamilyRole {
  return value==='guardian' || value==='student';
}

export function validStudentPortalGrade(value:unknown):value is number {
  return typeof value==='number' && Number.isInteger(value) && value>=1 && value<=12;
}

export function familyEligible(state:State, student:Student, role:FamilyRole) {
  if (role==='guardian') return state.brand.parentPortal===true;
  const grade = /^(?:(?:grade|class|std\.?|year)\s+)?([1-9]|1[0-2])$/i.exec(student.grade.trim());
  const minimum = validStudentPortalGrade(state.brand.studentPortalMinGrade) ? state.brand.studentPortalMinGrade : 6;
  return state.brand.studentPortal===true && grade!==null && Number(grade[1])>=minimum;
}
