export const certificateKinds = {transfer:'Transfer certificate',bonafide:'Bonafide certificate'};
export type CertificateKind = keyof typeof certificateKinds;
export const certificateRoles = {office:'Front office',finance:'Finance',library:'Library',principal:'Principal',director:'Director'};
export type CertificateStaffView = keyof typeof certificateRoles;
export type CertificateAction = 'request'|'clear_finance'|'clear_library'|'approve'|'decline'|'issue'|'cancel';
export const certificateActions: Record<CertificateStaffView|'guardian',readonly CertificateAction[]> = {
  office:['request','issue','cancel'],finance:['clear_finance'],library:['clear_library'],
  principal:['approve','decline'],director:[],guardian:['request'],
};
export const certificateStages = {
  clearance:'Awaiting clearance',approval:'Awaiting approval',approved:'Ready to issue',
  declined:'Declined',issued:'Issued',cancelled:'Cancelled',
};
export type CertificateStage = keyof typeof certificateStages;
export type CertificateRecord = {
  id:string; kind:CertificateKind; stage:CertificateStage; revision:number; requestedOn:string; issuedOn:string|null;
  student?:string; admissionNo?:string; campus?:string; serial:string|null; finance:boolean; library:boolean;
  note?:string; approver?:string|null; approverRole?:'Principal'|'Director'; decisionNote?:string|null;
};
export type CertificateQueue = {
  records:CertificateRecord[]; today:string; hasMore:boolean; campusMissing?:boolean; students?:{id:string;name:string;admissionNo:string}[];
};

export function certificateSerial(kind:CertificateKind,serial:number) {
  return (kind==='transfer'?'TC-':'BF-') + String(serial).padStart(6,'0');
}
