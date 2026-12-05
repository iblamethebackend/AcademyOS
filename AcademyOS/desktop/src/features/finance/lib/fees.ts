export const feeMethods = {cash:'Cash',bank_transfer:'Bank transfer',upi:'UPI'};
export type FeeMethod = keyof typeof feeMethods;
export type FeeReceiptMethod = FeeMethod | 'upi_test';
export type FeePaymentReview = {payment:string;amount:number;currency:string};
export type FeeReceipt = {id:string;amount:number;method:FeeReceiptMethod;date:string;reversed:boolean;reference?:string;reason?:string|null};
export type FeeCharge = {id:string;title:string;amount:number;paid:number;dueOn:string;receiptCount:number;receipts:FeeReceipt[];testPaymentReview?:true|FeePaymentReview};
export type FeeTotals = {charged:number;paid:number;outstanding:number;overdue:number};
export type FeeOverview = FeeTotals & {collected_today:number;collected_month:number};
export type FeeStatement = {totals:FeeTotals;charges:FeeCharge[];hasMore:boolean;testCheckout?:boolean};
export function feePage(params:URLSearchParams) {
  const page = Number(params.get('page') ?? '0');
  return Number.isInteger(page) && page>=0 && page<=10000 ? page : null;
}
const inr = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
export function feeAmount(paise:number) {return inr.format(paise/100)}
export function parsePaise(value:unknown) {
  if (typeof value!=='string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) return null;
  const [rupees,paise=''] = value.split('.');
  const amount = Number(rupees)*100+Number(paise.padEnd(2,'0'));
  return amount>0 && amount<=100000000 ? amount : null;
}
