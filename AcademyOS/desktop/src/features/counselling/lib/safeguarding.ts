export const safeguardingLeadRole = 'Safeguarding Lead';
export const safeguardingEndpoint = '/api/staff/counselling/safeguarding';
export const safeguardingUrgencies = {urgent:'Urgent',standard:'Standard'} as const;
export const safeguardingStatuses = {new:'New',acknowledged:'Acknowledged',resolved:'Resolved'} as const;
export const breakGlassLimits = {min:15,max:500} as const;
export const safeguardingDetailsLimit = 3000;
export type SafeguardingAudience = 'counsellor' | 'lead';
export type SafeguardingEscalation = {
  id:string;
  urgency:keyof typeof safeguardingUrgencies;
  status:keyof typeof safeguardingStatuses;
  createdAt:string;
  studentName?:string;
  leadName?:string;
};
export type SafeguardingDetails = Omit<SafeguardingEscalation,'studentName'|'leadName'> & {
  studentName:string|null;
  counsellorName:string|null;
  leadName:string|null;
  details:string;
};
export type SafeguardingLead = {id:string;name:string};
