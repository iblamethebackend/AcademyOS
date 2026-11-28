export const onboardingFilters={in_progress:'In progress',complete:'Completed',all:'All hires'} as const;
export type OnboardingFilter=keyof typeof onboardingFilters;
export const onboardingChecks={
  paperwork:'Employment paperwork collected',checks:'Required checks completed',induction:'Campus induction completed',
} as const;
export const onboardingAccessLabels={
  not_on_roster:'Awaiting staff roster entry',needs_invite:'Awaiting invitation',pending:'Invitation pending',
  accepted:'Invitation accepted',expired:'Invitation expired',delivery_failed:'Invitation delivery failed',revoked:'Access revoked',
} as const;
export type OnboardingRecord={
  id:string;name:string;job:string;campus:string;joiningOn:string|null;steps:number;revision:number;
  access:keyof typeof onboardingAccessLabels;
}&Record<keyof typeof onboardingChecks,boolean>;
export type OnboardingPage={
  campuses:{id:string;name:string}[];records:OnboardingRecord[];hasMore:boolean;inProgress:number;complete:number;
};
