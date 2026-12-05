export const permissionSlipLimit = 2000;
export type PermissionDecision = 'approved'|'declined';
export type PermissionStatus = 'pending'|PermissionDecision;
export const permissionLabels = {pending:'Pending',approved:'Approved',declined:'Declined'};
export const permissionTones = {pending:'sand',approved:'sage',declined:'rose'};

export type PermissionRegister = {
  title:string;
  date:string;
  today:string;
  canEdit:boolean;
  eventRevision:number;
  classes:{id:string;name:string}[];
  slip:{instructions:string;dueOn:string;classIds:string[];revision:number}|null;
  counts:Record<PermissionStatus,number>;
  records:{id:string;name:string;reference:string;className:string;status:PermissionStatus}[];
  hasMore:boolean;
};

export type FamilyPermissionSlip = {
  id:string;
  title:string;
  date:string;
  startsAt:string|null;
  location:string;
  dueOn:string;
  instructions:string;
  status:PermissionStatus;
  eventRevision:number;
  slipRevision:number;
  responseRevision:number;
  canRespond:boolean;
};
