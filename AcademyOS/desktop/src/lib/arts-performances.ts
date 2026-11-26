import type {AssetPage} from './performing-arts';

export const performanceStatuses = {planned:'Planned',completed:'Completed',cancelled:'Cancelled'} as const;
export const performanceKinds = {ensemble:'Ensembles',asset:'Equipment',rehearsal:'Rehearsals'} as const;
export const artsReservationChangeEvent = 'academyos:arts-reservations-changed';
export const performanceActions = ['create','edit','add_link','remove_link','reserve_asset','release_asset'] as const;
export type PerformanceAction = typeof performanceActions[number];
export type PerformanceKind = keyof typeof performanceKinds;
export type PerformanceStatus = keyof typeof performanceStatuses;
export type Performance = {
  id:string;campusId:string;title:string;venue:string;date:string;startsAt:string;endsAt:string;
  status:PerformanceStatus;revision:number;
};
export type PerformanceResource = {
  id:string;kind:PerformanceKind;name:string;code:string|null;onLoanUntil:string|null;needsRepair:boolean|null;
  reserved:boolean;reservationRevision:number;
  archived:boolean|null;date:string|null;startsAt:string|null;endsAt:string|null;cancelled:boolean|null;room:string|null; sameCampus:boolean;
};
export type PerformanceChoice = {id:string;name:string;detail:string;date:string|null};
export type PerformancePage<T> = AssetPage<T>;

export type ParticipationClass = {id:string;name:string;students:string[]};
export type ParticipationPreview = {
  classes:ParticipationClass[];count:number;active:boolean;revision:number;changed:boolean;token:string;
};
export type TeacherPerformance = Pick<Performance,'id'|'title'|'venue'|'date'|'startsAt'|'endsAt'|'status'> & {classes:ParticipationClass[]};
export type TeacherPerformancePage = {records:TeacherPerformance[];hasMore:boolean};
