export const recruitmentStages={
  applied:'Applied',shortlisted:'Shortlisted',interview:'Interview',offer_pending:'Offer awaiting approval',
  offer_approved:'Offer approved',hired:'Hired',closed:'Closed',
} as const;
export type RecruitmentStage=keyof typeof recruitmentStages;
export const recruitmentActions={
  save_vacancy:'Save vacancy',save_candidate:'Save candidate',shortlist:'Shortlist candidate',
  interview:'Schedule interview',request_offer:'Request offer approval',approve_offer:'Approve offer',
  return_offer:'Return to HR',hire:'Record hire',close_candidate:'Close candidacy',
} as const;
export type RecruitmentAction=keyof typeof recruitmentActions;
export type RecruitmentVacancy={
  id:string;title:string;campusId:string;campus:string;positions:number;open:boolean;
  revision:number;candidates:number;hired:number;reserved:number;
};
export type RecruitmentCandidate={
  id:string;name:string;email:string|null;stage:RecruitmentStage;interviewOn:string|null;vacancy:string;
  vacancyId:string;campus:string|null;revision:number;directorNote:string|null;
};
export type RecruitmentPage<T>={
  campuses:{id:string;name:string}[];records:T[];hasMore:boolean;
  opening:Pick<RecruitmentVacancy,'id'|'title'|'open'>|null;
};
