export const studentRegisterPath = '/api/staff/admissions/student-register';
export const srNumberLimit = 64;
export const studentRegisterSearchLimit = 100;

export type StudentRegisterRow = {
  id:string; name:string; admissionNo:string; grade:string; className:string|null;
  campusId:string; campus:string; srNumber:string|null;
};

export type StudentRegisterSearch = {
  students:StudentRegisterRow[];
  campuses:{id:string;name:string}[];
  hasMore:boolean;
};

export const guardianLinkLabels = {
  linked:'Linked account',invited:'Awaiting acceptance',account_removed:'Account removed',
};

export type StudentRegisterRecord = StudentRegisterRow & {
  guardians:{email:string;status:keyof typeof guardianLinkLabels}[];
  siblings:Pick<StudentRegisterRow,'id'|'name'|'admissionNo'|'className'|'grade'|'campus'>[];
};

export type StudentRegisterAction =
  | {action:'set_sr';srNumber:string;previousSr:string|null}
  | {action:'link_sibling'|'unlink_sibling';siblingId:string};
