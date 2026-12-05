export const facilitiesRole='Facilities & Stores';
export const facilitiesPriorities={routine:'Routine',normal:'Normal',urgent:'Urgent'} as const;
export const facilitiesStatuses={reported:'Reported',assigned:'Assigned',resolved:'Awaiting confirmation',closed:'Closed'} as const;
export const facilitiesActions=['report','assign','resolve','close','reopen'] as const;
export const facilitiesFilters={open:'Open',resolved:'Awaiting confirmation',closed:'Closed',all:'All requests'} as const;
export const facilitiesPhotoLimit=3*1024*1024;

export type FacilitiesAction=(typeof facilitiesActions)[number];
export type FacilitiesView='mine'|'facilities'|'summary';
export type FacilitiesPriority=keyof typeof facilitiesPriorities;
export type FacilitiesStatus=keyof typeof facilitiesStatuses;
export type FacilitiesFilter=keyof typeof facilitiesFilters;
export type FacilitiesCampus={id:string;name:string};
export type FacilitiesStaff={id:string;name:string;campusId:string};
export type FacilitiesEvent={action:FacilitiesAction;detail:string|null;at:string};
export type FacilitiesOrder={
  id:string;campusId:string;title:string;location:string;description:string;priority:FacilitiesPriority;
  status:FacilitiesStatus;date:string;revision:number;assignedTo:string|null;assignee:string|null;
  reporter:string|null;resolution:string|null;hasPhoto:boolean;history:FacilitiesEvent[];
};
export type FacilitiesSummary={campusId:string;open:number;urgent:number;older:number;awaiting:number;oldest:string|null};
export type FacilitiesPage<T>={campuses:FacilitiesCampus[];staff:FacilitiesStaff[];records:T[];hasMore:boolean};
