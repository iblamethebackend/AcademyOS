export const probationFilters={open:'Open reviews',attention:'Due soon or overdue',confirmed:'Confirmed'} as const;
export type ProbationFilter=keyof typeof probationFilters;

export const probationActions={schedule:'Set review date',extend:'Extend probation',confirm:'Confirm probation'} as const;
export type ProbationAction=keyof typeof probationActions;

export const probationStatus={
  unscheduled:{label:'Date needed',tone:'sand'},
  scheduled:{label:'Scheduled',tone:'sky'},
  due_soon:{label:'Due within 14 days',tone:'sand'},
  overdue:{label:'Overdue',tone:'rose'},
  confirmed:{label:'Confirmed',tone:'sage'},
} as const;

export type ProbationEvent={
  revision:number;action:ProbationAction;dueOn:string;date:string;note:string;
};
export type ProbationRecord={
  id:string;name:string;job:string;campus:string;joiningOn:string|null;dueOn:string|null;
  status:keyof typeof probationStatus;revision:number;history:ProbationEvent[];
};
export type ProbationPage={
  campuses:{id:string;name:string}[];today:string;overdue:number;dueSoon:number;hasMore:boolean;records:ProbationRecord[];
};
