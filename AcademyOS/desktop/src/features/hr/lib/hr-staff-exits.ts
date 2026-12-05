export const staffExitStatuses={open:'In progress',cleared:'Cleared',cancelled:'Cancelled'} as const;
export type StaffExitStatus=keyof typeof staffExitStatuses;

export const staffExitChecklist={
  handover:'Work and responsibilities handed over',
  property:'School property accounted for',
  finance:'Finance clearance confirmed',
  access:'Systems access reviewed',
} as const;
export type StaffExitChecklist=Record<keyof typeof staffExitChecklist,boolean>;
export type StaffExitAction='save'|'clear'|'cancel';

export type StaffExitRecord=StaffExitChecklist&{
  id:string;
  staffName:string;
  campus:string;
  lastWorkingOn:string;
  status:StaffExitStatus;
  closedOn:string|null;
  revision:number;
};
export type StaffExitPage={
  assigned:boolean;
  eligibleCampuses:{id:string;name:string}[];
  records:StaffExitRecord[];
  hasMore:boolean;
  today:string;
};
