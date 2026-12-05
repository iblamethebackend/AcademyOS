import 'server-only';
import {join} from 'node:path';
import type PdfKitDocument from 'pdfkit';
import {admissionOfferNumber,type IssuedAdmissionOffer} from '@/features/admissions/lib/admission-offers';
import {dateLabel} from '@/features/teacher/lib/model';

const PDFDocument:typeof PdfKitDocument = require('pdfkit');

export function buildAdmissionOfferPdf(offer:IssuedAdmissionOffer) {
  const {document:letter} = offer;
  const number = admissionOfferNumber(offer.serial);
  const doc = new PDFDocument({
    size:'A4',margin:52,font:join(process.cwd(),'src/server/documents/fonts/NotoSansDevanagari.ttf'),
    info:{Title:'Admission offer '+number,Author:letter.school,Creator:'AcademyOS'},
  });
  const width = doc.page.width-doc.page.margins.left-doc.page.margins.right;
  const ink = '#172137';
  const muted = '#495870';
  const accent = '#6241B7';

  function text(value:string,size:number,color=ink) {
    // Shape Devanagari separately from Latin runs in names and school details.
    const runs = value.split(/([\p{Script=Devanagari}\u200c\u200d]+)/u).filter(Boolean);
    doc.fontSize(size).fillColor(color);
    runs.forEach((run,index)=>doc.text(run,{width,continued:index<runs.length-1}));
  }

  text(letter.school,17);
  text([letter.email,letter.phone].filter(Boolean).join('  ·  '),10,muted);
  doc.moveDown(1.25);
  doc.moveTo(doc.x,doc.y).lineTo(doc.x+width,doc.y).lineWidth(1.5).strokeColor(accent).stroke();
  doc.moveDown(1.25);
  text('Offer of admission',27);
  text(number+'  ·  '+dateLabel(offer.issued_on,{day:'numeric',month:'long',year:'numeric'}),12,muted);
  doc.moveDown(1.4);
  text('Dear '+letter.guardian+',',12);
  doc.moveDown(.7);
  text(`We are pleased to offer ${letter.student} admission to ${letter.grade} at ${letter.campus}.`,13);
  doc.moveDown(1.1);
  text('Grade  ·  '+letter.grade,12);
  text('Campus  ·  '+letter.campus,12);
  if (letter.academicYear) text('Academic year  ·  '+letter.academicYear,12);
  doc.moveDown(1.1);
  text('Please contact the Admissions office to confirm acceptance and complete enrolment.',12);
  doc.moveDown(1.35);
  text(letter.issuer,12);
  text('Issued by '+letter.school,11,muted);

  const chunks:Buffer[] = [];
  const output = new Promise<Blob>((resolve,reject)=>{
    doc.on('data',(chunk:Buffer)=>chunks.push(chunk));
    doc.once('error',reject);
    doc.once('end',()=>resolve(new Blob([new Uint8Array(Buffer.concat(chunks))],{type:'application/pdf'})));
  });
  doc.end();
  return output;
}
