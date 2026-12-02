import {studentRegisterPath} from './student-register';

export const studentIdentifiersPath = studentRegisterPath+'/identifiers';
export const studentIdentifierKinds = ['board_roll','pen','apaar'] as const;
export type StudentIdentifierKind = typeof studentIdentifierKinds[number];

export const studentIdentifierLabels:Record<StudentIdentifierKind,string> = {
  board_roll:'Board roll number',
  pen:'Permanent Education Number (PEN)',
  apaar:'APAAR ID',
};
export const examSessionLimit = 64;
export const studentIdentifierLimits:Record<StudentIdentifierKind,number> = {board_roll:64,pen:32,apaar:12};

export type StudentIdentifier = {kind:StudentIdentifierKind;session:string;value:string;revision:string};
export type StudentIdentifiers = {records:StudentIdentifier[]};

export function isStudentIdentifierKind(value:unknown):value is StudentIdentifierKind {
  return studentIdentifierKinds.some(kind=>kind===value);
}

export function validStudentIdentifier(kind:StudentIdentifierKind,value:string) {
  if (kind==='apaar') return /^[0-9]{12}$/.test(value);
  if (kind==='pen') return /^[0-9]{1,32}$/.test(value);
  return validIdentifierText(value,studentIdentifierLimits.board_roll);
}

export function validIdentifierText(value:unknown,max:number):value is string {
  return typeof value==='string' && value.length>0 && value.length<=max && !/[\p{Cc}]/u.test(value);
}
