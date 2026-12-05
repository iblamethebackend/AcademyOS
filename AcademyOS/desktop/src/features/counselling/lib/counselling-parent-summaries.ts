export const staffParentSummariesEndpoint = '/api/staff/counselling/parent-summaries';
export const guardianParentSummariesEndpoint = '/api/family/counselling-summaries';
export const parentSummaryLimits = {title:120,body:3000,recipients:20} as const;

export type ParentSummary = {id:string;title:string;publishedAt:string};
export type ParentSummaryDetail = ParentSummary & {body:string};
export type StaffParentSummary = ParentSummary & {studentName:string;withdrawn:boolean};
export type StaffParentSummaryDetail = StaffParentSummary & {
  body:string;
  recipients:{email:string;active:boolean}[];
};
export type ParentSummaryRecipient = {id:string;email:string};
