export const mentoringStatuses = {
  requested:'Requested',
  matched:'Matched',
  in_progress:'In progress',
  completed:'Completed',
  cancelled:'Cancelled',
} as const;
export type MentoringStatus = keyof typeof mentoringStatuses;
export const isMentoringStatus = (value: unknown): value is MentoringStatus =>
  typeof value==='string' && Object.hasOwn(mentoringStatuses,value);

export type AlumniMentor = {id:string;name:string;batch:number;occupation:string;archived?:boolean};
export type MentoringRequest = {
  id:string;requester:string;topic:string;details:string;status:MentoringStatus;
  mentor:AlumniMentor|null;revision:number;updatedAt:string;
};
export type MentoringRegister = {
  requests:MentoringRequest[];counts:{waiting:number;active:number};hasMore:boolean;
};
export type MentorSearch = {mentors:AlumniMentor[];hasMore:boolean};
