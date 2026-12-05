import 'server-only';
import {quoteCsvText as quote} from '@/shared/lib/csv';

export type PayrollExport={
  campus:string;
  records:{
    id:string;name:string;role:string;netPaise:number;
    paidOn:string|null;reference:string|null;
  }[];
};

const columns=['Payroll month','Campus','Staff ID','Staff name','Role','Net pay (INR)','Payout status','Payment date','Payment reference'];


export function formatPayrollCsv(month:string,{campus,records}:PayrollExport) {
  const rows=records.map(record=>[
    quote(month),quote(campus),quote(record.id),quote(record.name),quote(record.role),
    (record.netPaise/100).toFixed(2),
    quote(record.paidOn?'Paid':record.netPaise===0?'No payout due':'Unpaid'),
    quote(record.paidOn??''),quote(record.reference??''),
  ].join(','));
  return '\ufeff'+[columns.map(quote).join(','),...rows].join('\r\n')+'\r\n';
}
