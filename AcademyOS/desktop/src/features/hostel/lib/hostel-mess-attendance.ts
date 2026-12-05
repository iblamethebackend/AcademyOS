import type {HostelCampus,HostelMeal} from './hostel';

export type MessStatus='present'|'absent';
export type MessCounts={present:number;absent:number;unmarked:number};
export type MessStudent={
  studentId:string;
  campusId:string;
  name:string;
  reference:string|null;
  roomName:string|null;
  assignmentId:string|null;
  status:MessStatus|null;
  revision:number;
};
export type MessAttendancePage={
  date:string;
  campuses:HostelCampus[];
  counts:Record<HostelMeal,MessCounts>;
  records:MessStudent[];
  hasMore:boolean;
};
