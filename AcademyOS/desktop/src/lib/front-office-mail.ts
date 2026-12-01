export const mailDirections={inward:'Incoming',dispatch:'Outgoing'} as const;
export const mailFollowUpFilters={all:'All follow-ups',pending:'Pending',overdue:'Overdue',completed:'Completed'} as const;
export const mailLimits={reference:100,correspondent:120,subject:200,followUpNote:400,query:100};
export type MailDirection=keyof typeof mailDirections;
export type MailFollowUpFilter=keyof typeof mailFollowUpFilters;
export type MailRecord={
  id:string;direction:MailDirection;reference:string;correspondent:string;subject:string;date:string;revision:number;
  followUpDueOn:string|null;followUpNote:string|null;completedAt:string|null;
};
export type MailRegister={
  campusId:string|null;campuses:{id:string;name:string}[];today:string;
  pendingCount:number;overdueCount:number;records:MailRecord[];hasMore:boolean;
};
