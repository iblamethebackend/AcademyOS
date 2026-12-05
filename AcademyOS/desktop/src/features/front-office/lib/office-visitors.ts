import { dateFormat } from '@/shared/lib/dates';
export const visitorNameLimit=100;
export const visitorHostLimit=100;
export const visitorReasonLimit=300;

export type VisitorView='active'|'history';
export type VisitorVisit={
  id:string;passNumber:number;name:string;host:string;reason:string;checkedInAt:string;checkedOutAt:string|null;
};
export type VisitorLog={
  campusId:string|null;campuses:{id:string;name:string}[];activeCount:number;
  visits:VisitorVisit[];hasMore:boolean;timezone:string;
};
export type VisitorChange=Pick<VisitorVisit,'id'|'passNumber'|'checkedOutAt'>;

export function gatePassNumber(number:number) {
  return 'GP-'+String(number).padStart(6,'0');
}

export function visitTimestamp(value:string,timezone:string) {
  return dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:timezone}).format(new Date(value));
}
