import type {StudentRegisterRow} from '@/features/people/lib/student-register';

export const admissionSiblingPath = '/api/staff/admissions/sibling-priority';

export const admissionSiblingLabels = {
  confirmed:'Sibling priority',
  needs_recheck:'Sibling needs rechecking',
};

export type AdmissionSiblingStatus = keyof typeof admissionSiblingLabels;

export type AdmissionSiblingConfirmation = {
  revision:number;
  status:AdmissionSiblingStatus|null;
  sibling:Pick<StudentRegisterRow,'name'|'admissionNo'|'grade'|'className'|'campus'>|null;
  canEdit:boolean;
  campusMissing:boolean;
};
