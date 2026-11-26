export const reportWindowLimit = 16;
export const reportPageSize = 20;
export const reportRoles = {exams:'Examinations',principal:'Principal',director:'Director'} as const;
export type ReportView = keyof typeof reportRoles;
export const reportStatuses = {draft:'Awaiting approval',published:'Published',withdrawn:'Withdrawn',discarded:'Discarded',returned:'Returned for changes'};
export type ReportStatus = keyof typeof reportStatuses;
export type ReportAction = 'draft'|'publish'|'withdraw'|'discard';
export type ReportSummary = {
  id:string; title:string; class_name:string; campus_name:string; school_name:string; academic_year:string;
  published_on:string|null; publisher_name:string|null; publisher_role?:'Principal'|'Director';
};
export type ReportRun = ReportSummary & {status:ReportStatus; revision:number; student_count:number; withdrawal_reason?:string|null; return_reason?:string|null};
export type ReportMark = {subject:string;assessment:string;kind:'Score'|'Absent'|'Exempt';score:number|null;maxScore:number};
export type ReportStudent = {studentId:string;studentName:string;admissionNumber:string};
export type StudentReport = Omit<ReportStudent,'studentId'> & {marks:ReportMark[]};
export type ReportQueue = {reports:ReportRun[];hasMore:boolean;campusMissing?:boolean;classes?:{id:string;name:string}[];academicYear?:string};
export type ReportWindows = {windows:{id:string;title:string;subject:string;maxScore:number}[];hasMore:boolean};
export type ReportPreview = {report:ReportRun;students?:ReportStudent[];card?:StudentReport};
export type FamilyReports = {reports:(ReportSummary & {card:StudentReport|null})[];hasMore:boolean};

export function reportPage(params:URLSearchParams) {
  const page = Number(params.get('page') ?? '0');
  return Number.isInteger(page) && page>=0 && page<=10000 ? page : null;
}
