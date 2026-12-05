export const admissionsConversionPath = '/api/staff/admissions/conversion';

export const conversionStages = [
  {key:'enquiries',label:'Enquiries'},
  {key:'applied',label:'Applied'},
  {key:'interaction',label:'Interaction'},
  {key:'offered',label:'Offered'},
  {key:'enrolled',label:'Enrolled'},
] as const;

export type ConversionCounts = Record<(typeof conversionStages)[number]['key'],number>;
export type ConversionRow = {grade:string;counts:ConversionCounts};
export type CampusConversionRow = ConversionRow & {campusId:string;campus:string};
export type AdmissionsConversionReport = {
  from:string;through:string;today:string;
  campusMissing:boolean;
  campuses:{id:string;name:string}[];
  grades:string[];
  totals:ConversionCounts;
  campusRows:CampusConversionRow[];
  unassignedRows:ConversionRow[]|null;
};
