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

export const admissionResponseChannels = {
  phone:'Phone',email:'Email',whatsapp:'WhatsApp',in_person:'In person',other:'Other',
};
export type AdmissionResponseChannel = keyof typeof admissionResponseChannels;
export const admissionResponseDeadlineMs = 24 * 60 * 60 * 1000;
export const admissionActivityFilters = {
  new_today:'New enquiries today',follow_ups_due:'Follow-ups due',overdue_enquiries:'Unanswered for 24 hours',
};
export type AdmissionResponseMetrics = {newToday:number;overdueEnquiries:number;averageResponseSeconds:number|null};

export function admissionResponseTime(seconds:number) {
  const minutes = Math.floor(seconds/60);
  if (minutes<1) return '<1 min';
  const hours = Math.floor(minutes/60);
  const remainder = minutes%60;
  return [hours>0 ? hours+' h' : '',remainder>0 ? remainder+' min' : ''].filter(Boolean).join(' ');
}

export type Admission = {
  id:string; student_name:string; guardian_name:string; guardian_email:string; grade:string; source:string;
  stage:AdmissionStage; follow_up_on:string|null; receipt_reference:string|null; admission_number:string|null; revision:number;
  document_checklist:AdmissionDocumentChecklist;
  created_at:string;first_response_at:string|null;first_response_channel:AdmissionResponseChannel|null;
};
export type AdmissionSummary = {stage:AdmissionStage; total:number; due:number}[];
export type AdmissionSeatCategory = 'general'|'rte';
export type AdmissionSection = ReturnType<typeof classSeats> & {
  id:string;name:string;grade:string;section:string;stream:string;campusId:string;campus:string;
};
export type AdmissionBoard = {
  summary:AdmissionSummary; responseMetrics:AdmissionResponseMetrics; today:string; responseCutoff:string;
  records:Admission[]; hasMore:boolean;
  grades:string[]; classes:AdmissionSection[];
};
