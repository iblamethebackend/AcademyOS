import type {HostelCampus} from './hostel';

export const hostelLeaveViews={pending:'Pending requests',out:'Currently out',tonight:'Out tonight',history:'All leave'} as const;
export type HostelLeaveView=keyof typeof hostelLeaveViews;
export type HostelLeaveAction='request'|'approve'|'decline'|'depart'|'return';
export type HostelLeaveStudent={assignmentId:string;name:string;reference:string|null;campusName:string};
export type HostelLeaveRecord={
  id:string;
  campusId:string;
  studentName:string|null;
  reference:string|null;
  startsAt:string;
  expectedReturnAt:string;
  reason:string|null;
  status:'pending'|'approved'|'declined';
  declineReason:string|null;
  departedAt:string|null;
  returnedAt:string|null;
  overdue:boolean;
  canApprove:boolean;
  canDepart:boolean;
};
export type HostelLeavePage={
  campuses:HostelCampus[];
  counts:Record<Exclude<HostelLeaveView,'history'>,number>;
  timezone:string;
  records:HostelLeaveRecord[];
  hasMore:boolean;
};
