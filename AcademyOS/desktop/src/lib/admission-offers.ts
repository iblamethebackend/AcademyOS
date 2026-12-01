export const admissionOffersPath = '/api/staff/admissions/offers';
export const admissionOfferActions = ['issue','request_exception'] as const;
export type AdmissionOfferAction = typeof admissionOfferActions[number];
export type AdmissionOfferState = {
  status:'pending'|'approved'|'declined'|'issued';
  campus_id:string;
  decision_note:string|null;
  serial:number|null;
};
export type AdmissionOfferDocument = {
  student:string;guardian:string;grade:string;campus:string;school:string;
  academicYear:string;email:string;phone:string;issuer:string;
};
export type IssuedAdmissionOffer = {
  admission_id:string;serial:number;issued_on:string;document:AdmissionOfferDocument;
};
export type AdmissionOfferRegisterEntry = Omit<IssuedAdmissionOffer,'document'> &
  Pick<AdmissionOfferDocument,'student'|'grade'|'campus'|'issuer'>;
export type AdmissionOfferRegister = {records:AdmissionOfferRegisterEntry[];hasMore:boolean};

export function admissionOfferNumber(serial:number) {
  return 'OFR-'+String(serial).padStart(6,'0');
}
