export const licenceFilters = {
  active:'Active licences',
  attention:'Expiring or expired',
  archived:'Archived licences',
} as const;
export type LicenceFilter = keyof typeof licenceFilters;

export type SoftwareLicence = {
  id:string;
  campusId:string;
  software:string;
  vendor:string|null;
  seats:number|null;
  expiresOn:string;
  daysLeft:number;
  archived:boolean;
  revision:number;
};

export type SoftwareLicencePage = {
  expiring:number;
  expired:number;
  records:SoftwareLicence[];
  hasMore:boolean;
};
