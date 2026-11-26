import type {AssetPage} from './performing-arts';

export const performanceStatuses = {planned:'Planned',completed:'Completed',cancelled:'Cancelled'} as const;
export const performanceKinds = {ensemble:'Ensembles',asset:'Equipment',rehearsal:'Rehearsals'} as const;
export const performanceActions = ['create','edit','add_link','remove_link'] as const;
export type PerformanceAction = typeof performanceActions[number];
export type PerformanceKind = keyof typeof performanceKinds;
export type PerformanceStatus = keyof typeof performanceStatuses;
export type Performance = {
  id:string;campusId:string;title:string;venue:string;date:string;startsAt:string;endsAt:string;
  status:PerformanceStatus;revision:number;
};
export type PerformanceResource = {
  id:string;kind:PerformanceKind;name:string;code:string|null;onLoanUntil:string|null;needsRepair:boolean|null;
  archived:boolean|null;date:string|null;startsAt:string|null;endsAt:string|null;cancelled:boolean|null;room:string|null; sameCampus:boolean;
};
export type PerformanceChoice = {id:string;name:string;detail:string;date:string|null};
export type PerformancePage<T> = AssetPage<T>;
