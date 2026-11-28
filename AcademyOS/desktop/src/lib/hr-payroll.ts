export const payrollMaxPaise=999999999;
export const payrollMonthValid=(value:unknown):value is string=>
  typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value)&&!value.startsWith('0000');

export type PayrollAmounts={grossPaise:number;extrasPaise:number;deductionsPaise:number};
export type PayrollStaff={
  id:string;name:string;role:string;historical:boolean;sharedCampus:boolean;
  present:number;absent:number;approvedLeave:number;unmarked:number;revision:number;
  grossPaise:number|null;extrasPaise:number;deductionsPaise:number;
};
export type PayrollPage={
  campuses:{id:string;name:string}[];campusId:string|null;month:string;today:string;through:string;
  hasDraft:boolean;hasMore:boolean;calendarReady:boolean;workdays:number;entries:number;totalPaise:number;records:PayrollStaff[];
};

export function payrollPaise(value:FormDataEntryValue|null) {
  if(typeof value!=='string'||!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim()))return null;
  const [rupees,paise='']=value.trim().split('.');
  const amount=Number(rupees)*100+Number(paise.padEnd(2,'0'));
  return amount<=payrollMaxPaise?amount:null;
}
