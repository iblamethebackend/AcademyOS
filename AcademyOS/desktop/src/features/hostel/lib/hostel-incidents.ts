import type {HostelCampus,HostelPage} from './hostel';

export const maxHostelIncidentBoarders=20;
export const hostelIncidentViews={all:'All incidents',pending:'Needs follow-up'} as const;
export type HostelIncidentView=keyof typeof hostelIncidentViews;
export type HostelIncidentHeader={id:string;campusId:string;title:string;occurredAt:string};
export type HostelIncidentRow=HostelIncidentHeader&{openCount:number;overdueCount:number;nextDue:string|null};
export type HostelIncidentPage=HostelPage<HostelIncidentRow>&{
  campuses:HostelCampus[];
  timezone:string;
  pendingCount:number;
};
export type HostelIncidentFollowup={id:string;task:string;dueOn:string;completedAt:string|null;outcome:string|null};
export type HostelIncidentDetail=HostelIncidentHeader&{
  details:string;
  today:string;
  timezone:string;
  boarders:{id:string;name:string;reference:string|null}[];
  followups:HostelIncidentFollowup[];
};
