import 'server-only';
import {join} from 'node:path';
import type PdfKitDocument from 'pdfkit';
import {payslipApprovalDate,payslipBreakdown,payslipMonth,type Payslip} from '@/features/hr/lib/hr-payslips';

const PDFDocument:typeof PdfKitDocument=require('pdfkit');

export function buildPayslipPdf(slip:Payslip,timeZone:string) {
  const font=join(process.cwd(),'src/server/documents/fonts/NotoSansDevanagari.ttf');
  const doc=new PDFDocument({
    size:'A4',margin:48,font,
    info:{Title:'Payslip · '+payslipMonth(slip.month),Creator:'AcademyOS'},
  });
  const textColor='#192437';
  const mutedColor='#526076';
  const width=doc.page.width-doc.page.margins.left-doc.page.margins.right;

  function line(value:string,size:number,color:string) {
    // Shape Devanagari separately when a line mixes it with Latin text.
    const runs=value.split(/([\p{Script=Devanagari}\u200c\u200d]+)/u).filter(Boolean);
    doc.fontSize(size).fillColor(color);
    runs.forEach((run,index)=>{
      doc.text(run,{width,continued:index<runs.length-1});
    });
  }

  line('Payslip',30,textColor);
  doc.moveDown(0.25);
  line(payslipMonth(slip.month),15,mutedColor);
  doc.moveDown();
  line(slip.school,13,textColor);
  line(slip.campus,11,mutedColor);
  doc.moveDown();
  line(slip.name,14,textColor);
  line(slip.role,11,mutedColor);
  line('Approved '+payslipApprovalDate(slip.approvedAt,timeZone),11,mutedColor);
  doc.moveDown(1.6);

  const left=doc.page.margins.left;
  const rows=payslipBreakdown(slip);
  rows.forEach(({label,amount},index)=>{
    const y=doc.y;
    const net=index===rows.length-1;
    if(net)doc.rect(left,y,width,39).fill('#edf1f6');
    else doc.moveTo(left,y+38).lineTo(left+width,y+38).strokeColor('#d6dce6').stroke();

    doc.fontSize(net?14:12).fillColor(textColor)
      .text(label,left+12,y+11,{width:width/2});
    doc.text(amount,left+width/2,y+11,{width:width/2-12,align:'right'});
    doc.x=left;
    doc.y=y+40;
  });

  doc.moveDown();
  line('Issued from approved payroll. Your school handles payment separately.',10,mutedColor);

  const chunks:Buffer[]=[];
  const output=new Promise<Blob>((resolve,reject)=>{
    doc.on('data',(chunk:Buffer)=>chunks.push(chunk));
    doc.once('error',reject);
    doc.once('end',()=>resolve(new Blob([new Uint8Array(Buffer.concat(chunks))],{type:'application/pdf'})));
  });
  doc.end();
  return output;
}
