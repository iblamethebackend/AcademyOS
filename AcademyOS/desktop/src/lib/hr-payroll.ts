export const payrollMaxPaise=999999999;
export const payrollMonthValid=(value:unknown):value is string=>
  typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value)&&!value.startsWith('0000');

export const payrollIdentifier=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=64
  &&value.trim()===value&&!/[\u0000-\u001f\u007f]/.test(value);

export const payrollPayoutEndpoint='/api/staff/hr/payroll/payouts';
export const payrollExportEndpoint='/api/staff/hr/payroll/export';
export function payrollCsvFilename(campus:string,month:string) {
  const safeCampus=campus.replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'');
  return 'payroll-'+(safeCampus||'campus')+'-'+month+'.csv';
}
export const payoutReferenceMaxLength=120;
export const payoutReasonMaxLength=500;

function payoutText(value:unknown,maxLength:number) {
  if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f]/.test(value))return null;
  const text=value.trim();
  return text.length>0&&text.length<=maxLength?text:null;
}

export const payoutReference=(value:unknown)=>payoutText(value,payoutReferenceMaxLength);
export const payoutReason=(value:unknown)=>payoutText(value,payoutReasonMaxLength);

export type PayoutAction='record'|'correct'|'undo';
export type PayoutReceipt={paidOn:string;reference:string};
export type PayoutEvent={
  revision:number;action:PayoutAction;actor:string;changedAt:string;reason:string|null;
  before:PayoutReceipt|null;after:PayoutReceipt|null;
};
export type PayoutDetail={revision:number;receipt:PayoutReceipt|null;history:PayoutEvent[];timeZone:string};

export const payoutFilterLabels={all:'All',unpaid:'Unpaid',paid:'Paid'} as const;
export type PayoutFilter=keyof typeof payoutFilterLabels;
export const payoutFilterValid=(value:unknown):value is PayoutFilter=>value==='all'||value==='unpaid'||value==='paid';
export type PayrollPayout={status:'unpaid'|'not_due'}|({status:'paid'}&PayoutReceipt);
export type PayrollPayoutCounts={paid:number;unpaid:number;notDue:number};

export type PayrollAmounts={grossPaise:number;extrasPaise:number;deductionsPaise:number};
export type PayrollStaff={
  id:string;name:string;role:string;historical:boolean;sharedCampus:boolean;
  present:number;absent:number;approvedLeave:number;unmarked:number;revision:number;
  grossPaise:number|null;extrasPaise:number;deductionsPaise:number;
  payout?:PayrollPayout;
};
export type PayrollPage={
  campuses:{id:string;name:string}[];campusId:string|null;month:string;today:string;through:string;
  hasDraft:boolean;status:PayrollStatus|null;reviewRevision:number|null;decisionNote:string|null;
  hasMore:boolean;calendarReady:boolean;workdays:number;entries:number;totalPaise:number;records:PayrollStaff[];
  payoutCounts?:PayrollPayoutCounts;
};

export function payrollPaise(value:FormDataEntryValue|null) {
  if(typeof value!=='string'||!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim()))return null;
  const [rupees,paise='']=value.trim().split('.');
  const amount=Number(rupees)*100+Number(paise.padEnd(2,'0'));
  return amount<=payrollMaxPaise?amount:null;
}

export const payrollReviewEndpoint='/api/staff/hr/payroll/reviews';
export const payrollStatusLabels={draft:'Draft',submitted:'Awaiting approval',returned:'Returned to HR',approved:'Approved'} as const;
export type PayrollStatus=keyof typeof payrollStatusLabels;

export type PayrollReviewItem={campusId:string;campus:string;month:string;entries:number;totalPaise:number};
export type PayrollReviewQueue={records:PayrollReviewItem[];hasMore:boolean};
export type PayrollReviewDetail=Pick<PayrollPage,'entries'|'totalPaise'|'records'|'hasMore'|'through'>&{
  reviewRevision:number;status:'submitted'|'approved';canDecide:boolean;
};
