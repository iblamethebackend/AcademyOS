import type {CertificateStage} from '@/features/front-office/lib/certificates';

export const admissionIdCardPath = '/api/staff/admissions/student-id-card';
export const studentIdCardChanged = 'academyos-student-id-card-changed';

export type AdmissionIdCardStage = Extract<CertificateStage,'approval'|'approved'|'declined'|'issued'|'cancelled'>;

export type AdmissionIdCard = {available:false} | {
  available:true;
  student:string;
  admissionNo:string;
  grade:string;
  campus:string;
  canRequest:boolean;
  hasOtherCampusRequest:boolean;
  canOpenRegister:boolean;
  card:{id:string;stage:AdmissionIdCardStage;serial:string|null;issuedOn:string|null}|null;
};
