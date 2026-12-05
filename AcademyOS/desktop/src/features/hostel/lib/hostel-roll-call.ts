import type {HostelCampus,HostelPage} from './hostel';

export const hostelRollCallViews={all:'All boarders',unaccounted:'Unaccounted for',leave:'Out on leave'} as const;
export type HostelRollCallView=keyof typeof hostelRollCallViews;
export type HostelRollCallMark='present'|'absent';

export type HostelRollCallBoarder={
  assignmentId:string;
  campusId:string;
  studentId:string;
  name:string;
  reference:string|null;
  roomName:string;
  status:HostelRollCallMark|'on_leave'|'unmarked';
  expectedReturnAt:string|null;
  overdue:boolean;
  revision:number;
};

export type HostelRollCall=HostelPage<HostelRollCallBoarder>&{
  date:string;
  timezone:string;
  campuses:HostelCampus[];
  counts:{present:number;absent:number;onLeave:number;unaccounted:number};
};
