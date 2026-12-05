import type {FamilyRole} from '@/features/family-portal/lib/family-portals';

export const admissionFamilyInvitePath = '/api/staff/admissions/family-invites';
export const studentAccessConsentPath = '/api/family/student-access';

export const admissionFamilyInviteStatuses = {
  awaiting_consent:'Awaiting guardian consent',
  ready_to_invite:'Consent recorded',
  awaiting_acceptance:'Awaiting acceptance',
  accepted:'Accepted',
  expired:'Code expired',
  needs_new_code:'Needs a new code',
  account_removed:'Account removed',
} as const;

export type AdmissionFamilyLink = {
  id:string;email:string;role:FamilyRole;managed:boolean;consentAt:string|null;
  status:keyof typeof admissionFamilyInviteStatuses;
};

export type AdmissionFamilyOnboarding = {
  guardianEmail:string;guardianEligible:boolean;studentEligible:boolean;links:AdmissionFamilyLink[];timezone:string;
};

export type StudentAccessConsent = {request:{id:string;email:string;consented:boolean}|null};
