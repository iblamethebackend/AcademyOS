import type {CanteenAllergen} from '@/features/canteen/lib/canteen';

export const careAlertTitleLimit=100;
export const careAlertInstructionsLimit=500;

export type CareAlert={id:string;title:string;instructions:string};
export type MedicalCareAlert=CareAlert & {canteenAllergens:CanteenAllergen[]|null};
export type TeacherCareAlert=CareAlert & {studentName:string;className:string};
export type CareAlertPage<T extends CareAlert=CareAlert>={records:T[];hasMore:boolean};

export function careAlertText(value:unknown,limit:number,multiline=false) {
  if(typeof value!=='string')return null;
  const text=value.trim();
  const controls=multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/;
  return text&&text.length<=limit&&!controls.test(text)?text:null;
}
