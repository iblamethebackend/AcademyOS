import type {PayrollAmounts} from './hr-payroll';
import {dateFormat} from '@/shared/lib/dates';
import {formatInr} from '@/shared/lib/money';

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

const monthFormat=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'});
export const payslipMonth=(month:string)=>monthFormat.format(new Date(month+'-01T00:00:00Z'));
export const payslipApprovalDate=(approvedAt:string,timeZone:string)=>
  dateFormat('en-IN',{dateStyle:'medium',timeZone}).format(new Date(approvedAt));

export function payslipBreakdown({grossPaise,extrasPaise,deductionsPaise}:PayrollAmounts) {
  return [
    {label:'Gross pay',amount:formatInr(grossPaise)},
    {label:'Extra earnings',amount:formatInr(extrasPaise)},
    {label:'Deductions',amount:formatInr(deductionsPaise)},
    {label:'Net pay',amount:formatInr(grossPaise+extrasPaise-deductionsPaise)},
  ];
}
