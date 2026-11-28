export const appraisalFilters={all:'All appraisals',draft:'Drafts',finalized:'Finalized'} as const;
export type AppraisalFilter=keyof typeof appraisalFilters;

export type StaffAppraisal={
  id:string;
  staffName:string;
  campus:string;
  startsOn:string;
  endsOn:string;
  feedback:string;
  goals:string;
  finalizedOn:string|null;
  revision:number;
};

export type AppraisalPage={
  assigned:boolean;
  eligibleCampuses:{id:string;name:string}[];
  records:StaffAppraisal[];
  hasMore:boolean;
};
