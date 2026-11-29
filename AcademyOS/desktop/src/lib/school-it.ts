export const schoolItRole = 'School IT';

export const ticketStatuses = {open:'Open',in_progress:'In progress',resolved:'Resolved'} as const;
export const ticketPriorities = {low:'Low',normal:'Normal',high:'High',urgent:'Urgent'} as const;
export const deviceStatuses = {
  in_service:'In service',needs_repair:'Needs repair',out_of_service:'Out of service',retired:'Retired',
} as const;

export type ItView = 'tickets' | 'devices';
export type ItTicket = {
  id:string; campusId:string; revision:number; title:string; description:string;
  priority:keyof typeof ticketPriorities; status:keyof typeof ticketStatuses;
  assigneeId:string|null; assigneeName:string|null; resolution:string|null;
};
export type ItDevice = {
  id:string; campusId:string; revision:number; assetTag:string; name:string; deviceType:string;
  serialNumber:string|null; location:string; warrantyUntil:string|null; status:keyof typeof deviceStatuses;
};
export type ItCampus = {id:string; name:string; technicians:{id:string; name:string}[]};
export type ItDashboard = {
  campuses:ItCampus[];
  counts:{openTickets:number; urgentTickets:number; inService:number; needsRepair:number; outOfService:number; retired:number};
  records:(ItTicket | ItDevice)[];
  hasMore:boolean;
};
