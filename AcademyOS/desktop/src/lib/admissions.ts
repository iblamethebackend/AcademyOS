export const admissionLabels = {
  enquiry:'Enquiry',applied:'Applied',interaction:'Interaction',offered:'Offered',
  fee_verified:'Fee verified',admitted:'Admitted',withdrawn:'Withdrawn',
};
export type AdmissionStage = keyof typeof admissionLabels;
export const admissionStages = Object.keys(admissionLabels) as AdmissionStage[];

export type Admission = {
  id:string; student_name:string; guardian_name:string; guardian_email:string; grade:string; source:string;
  stage:AdmissionStage; follow_up_on:string|null; receipt_reference:string|null; admission_number:string|null; revision:number;
};
export type AdmissionSummary = {stage:AdmissionStage; total:number; due:number}[];
export type AdmissionBoard = {
  summary:AdmissionSummary; today:string; records:Admission[]; hasMore:boolean;
  grades:string[]; classes:{id:string;name:string;grade:string}[];
};
