export const fitnessUnits = {
  s:'Seconds',min:'Minutes',cm:'Centimetres',m:'Metres',km:'Kilometres',reps:'Repetitions',laps:'Laps',
} as const;
export const fitnessStatuses = {pending:'Pending',measured:'Measured',absent:'Absent',excused:'Excused'} as const;
export type FitnessUnit = keyof typeof fitnessUnits;
export type FitnessStatus = keyof typeof fitnessStatuses;
export type FitnessResult = {studentId:string;status:FitnessStatus;value:number|null};
export type FitnessStudent = Omit<FitnessResult,'studentId'> & {id:string;name:string;admissionNo:string};
export type FitnessTest = {id:string;campusId:string;classId:string;className:string;name:string;date:string;unit:FitnessUnit;revision:number};
export type FitnessProgress = FitnessTest & {recorded:number;total:number;classAvailable:boolean;settingsLocked:boolean};
export type FitnessList = {
  today:string;campuses:{id:string;name:string}[];classes:{id:string;campusId:string;name:string}[];
  records:FitnessProgress[];hasMore:boolean;
};
export type FitnessSheet = {test:FitnessTest;today:string;classAvailable:boolean;students:FitnessStudent[]};

export function validFitnessValue(value:unknown,unit?:FitnessUnit):value is number {
  return typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1000000 &&
    Number(value.toFixed(2))===value && (unit!=='reps'&&unit!=='laps'||Number.isInteger(value));
}
