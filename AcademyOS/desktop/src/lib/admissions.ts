import type {classSeats} from './classes';

export const admissionLabels = {
  enquiry:'Enquiry',applied:'Applied',interaction:'Interaction',offered:'Offered',
  fee_verified:'Fee verified',admitted:'Admitted',withdrawn:'Withdrawn',
};
export type AdmissionStage = keyof typeof admissionLabels;
export const admissionStages = Object.keys(admissionLabels) as AdmissionStage[];

export const admissionDocumentLabels = {
  birth_certificate:'Birth certificate',
  previous_tc:'Previous transfer certificate',
  previous_report_card:'Previous report card',
  address_proof:'Address proof',
  photo:'Photographs',
};
export type AdmissionDocument = keyof typeof admissionDocumentLabels;
export const admissionDocumentKeys = Object.keys(admissionDocumentLabels) as AdmissionDocument[];
export const admissionDocumentStatusLabels = {missing:'Missing',received:'Received',verified:'Verified'};
export type AdmissionDocumentStatus = keyof typeof admissionDocumentStatusLabels;
export type AdmissionDocumentChecklist = Partial<Record<AdmissionDocument,Exclude<AdmissionDocumentStatus,'missing'>>>;

export type Admission = {
  id:string; student_name:string; guardian_name:string; guardian_email:string; grade:string; source:string;
  stage:AdmissionStage; follow_up_on:string|null; receipt_reference:string|null; admission_number:string|null; revision:number;
  document_checklist:AdmissionDocumentChecklist;
};
export type AdmissionSummary = {stage:AdmissionStage; total:number; due:number}[];
export type AdmissionSeatCategory = 'general'|'rte';
export type AdmissionSection = ReturnType<typeof classSeats> & {
  id:string;name:string;grade:string;section:string;stream:string;campusId:string;campus:string;
};
export type AdmissionBoard = {
  summary:AdmissionSummary; today:string; records:Admission[]; hasMore:boolean;
  grades:string[]; classes:AdmissionSection[];
};
