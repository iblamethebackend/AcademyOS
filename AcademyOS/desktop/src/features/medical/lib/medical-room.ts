
export const medicalRole = 'Medical Room';
export const medicalViews = {log:'Visit log',callbacks:'Pending callbacks'} as const;
export const medicalCallbacks = {not_needed:'No callback needed',pending:'Callback pending',contacted:'Parent contacted'} as const;

export type MedicalCampus = {id:string;name:string};
export type MedicalStudent = {id:string;name:string;reference:string};
export type MedicalVisit = {
  id:string;
  visitedAt:string;
  reason:string;
  careGiven:string;
  sentHome:boolean;
  contactedAt:string|null;
};
export type StaffMedicalVisit = MedicalVisit & {
  campusId:string;
  studentName:string;
  callback:keyof typeof medicalCallbacks;
};
export type MedicalSummary = {
  campuses:MedicalCampus[];
  counts:{today:number;callbacks:number};
  today:string;
};
export type MedicalVisitWeek = {from:string;through:string;visits:number};
export type MedicalCampusMetrics = {
  campusId:string;
  campusName:string;
  students:number;
  vaccinated:number;
  visitWeeks:MedicalVisitWeek[];
};
export type MedicalLeadershipSummary = MedicalSummary & {campusMetrics?:MedicalCampusMetrics[]};
export type StaffMedicalPage = MedicalSummary & {
  records:StaffMedicalVisit[];
  hasMore:boolean;
  timezone:string;
};
export type GuardianMedicalPage = {records:MedicalVisit[];hasMore:boolean;timezone:string};

export function medicalRecordKey(value:unknown):value is string {
  return typeof value==='string' && value.length>=1 && value.length<=64 && value.trim()===value;
}

export function medicalPage(raw:string|null) {
  if(raw===null)return 0;
  return /^\d{1,5}$/.test(raw)&&Number(raw)<=10000?Number(raw):null;
}
