import type {PayrollAmounts} from './hr-payroll';
import {dateFormat} from '@/shared/lib/dates';

export const payslipsEndpoint='/api/staff/hr/payslips';

export type Payslip=PayrollAmounts&{
  month:string;
  approvedAt:string;
  school:string;
  campus:string;
  name:string;
  role:string;
};

export type PayslipPage={payslips:Payslip[];hasMore:boolean;timeZone:string};

const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const monthFormat=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'});
export const payslipMonth=(month:string)=>monthFormat.format(new Date(month+'-01T00:00:00Z'));
export const payslipApprovalDate=(approvedAt:string,timeZone:string)=>
  dateFormat('en-IN',{dateStyle:'medium',timeZone}).format(new Date(approvedAt));

export function payslipBreakdown({grossPaise,extrasPaise,deductionsPaise}:PayrollAmounts) {
  return [
    {label:'Gross pay',amount:currency.format(grossPaise/100)},
    {label:'Extra earnings',amount:currency.format(extrasPaise/100)},
    {label:'Deductions',amount:currency.format(deductionsPaise/100)},
    {label:'Net pay',amount:currency.format((grossPaise+extrasPaise-deductionsPaise)/100)},
  ];
}
