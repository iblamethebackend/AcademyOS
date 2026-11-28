import 'server-only';

export type PayrollExport={
  campus:string;
  records:{
    id:string;name:string;role:string;netPaise:number;
    paidOn:string|null;reference:string|null;
  }[];
};

const columns=['Payroll month','Campus','Staff ID','Staff name','Role','Net pay (INR)','Payout status','Payment date','Payment reference'];
const formulaLike=/^[\t\r\n]|^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f]*[=+@＝＋－＠-]/u;

function quote(value:string) {
  // Keep formula-like names and references as text when opened in a spreadsheet.
  const text=formulaLike.test(value)?"'"+value:value;
  return '"'+text.replaceAll('"','""')+'"';
}

export function formatPayrollCsv(month:string,{campus,records}:PayrollExport) {
  const rows=records.map(record=>[
    quote(month),quote(campus),quote(record.id),quote(record.name),quote(record.role),
    (record.netPaise/100).toFixed(2),
    quote(record.paidOn?'Paid':record.netPaise===0?'No payout due':'Unpaid'),
    quote(record.paidOn??''),quote(record.reference??''),
  ].join(','));
  return '\ufeff'+[columns.map(quote).join(','),...rows].join('\r\n')+'\r\n';
}
