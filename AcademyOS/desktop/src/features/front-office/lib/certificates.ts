export const staffCertificatesPath = '/api/staff/certificates';

export const certificateKinds = {
  transfer:'Transfer certificate',
  bonafide:'Bonafide certificate',
  character:'Character certificate',
  id_card:'Student ID card',
};
export type CertificateKind = keyof typeof certificateKinds;
export const certificateRoles = {office:'Front office',finance:'Finance',library:'Library',principal:'Principal',director:'Director'};
export type CertificateStaffView = keyof typeof certificateRoles;
export type CertificateAction = 'request'|'clear_finance'|'clear_library'|'approve'|'decline'|'issue'|'cancel';
export const certificateActions: Record<CertificateStaffView|'guardian',readonly CertificateAction[]> = {
  office:['request','issue','cancel'],finance:['clear_finance'],library:['clear_library'],
  principal:['approve','decline'],director:[],guardian:['request'],
};
export const certificateStages = {
  teacher_review:'Awaiting class teacher review',teacher_declined:'Declined by class teacher',
  clearance:'Awaiting clearance',approval:'Awaiting approval',approved:'Ready to issue',
  declined:'Declined',issued:'Issued',cancelled:'Cancelled',
};
export type CertificateStage = keyof typeof certificateStages;
export type ClassCertificateDecision = 'approved'|'declined';
export type ClassCertificateReview = 'pending'|ClassCertificateDecision;
export const classCertificateReviewLabels = {
  pending:certificateStages.teacher_review,approved:'Approved by class teacher',declined:certificateStages.teacher_declined,
};
export type ClassCertificateQueue = {
  records:(Pick<CertificateRecord,'id'|'kind'|'revision'|'requestedOn'|'student'|'admissionNo'|'note'> & {
    classReview:ClassCertificateReview; classReviewNote:string|null;
  })[];
  hasMore:boolean;
};
export type CertificateRecord = {
  id:string; kind:CertificateKind; stage:CertificateStage; revision:number; requestedOn:string; issuedOn:string|null;
  student?:string; admissionNo?:string; campus?:string; serial:string|null; finance:boolean; library:boolean;
  note?:string; approver?:string|null; approverRole?:'Principal'|'Director'; decisionNote?:string|null;
  classReview?:ClassCertificateReview|null; classReviewNote?:string|null;
};
export type CertificateQueue = {
  records:CertificateRecord[]; today:string; hasMore:boolean; campusMissing?:boolean; students?:{id:string;name:string;admissionNo:string}[];
};

export type StudentIdCard = {serial:string;issuedOn:string};

const certificateSerialPrefixes: Record<CertificateKind,string> = {
  transfer:'TC-',
  bonafide:'BF-',
  character:'CC-',
  id_card:'ID-',
};

export function certificateSerial(kind:CertificateKind,serial:number) {
  return certificateSerialPrefixes[kind] + String(serial).padStart(6,'0');
}
