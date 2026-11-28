export const hrRole = 'HR';
export const leaveKinds = {casual:'Casual leave',sick:'Sick leave',earned:'Earned leave'} as const;
export type LeaveKind = keyof typeof leaveKinds;
export const leaveStatuses = {pending:'Awaiting approval',approved:'Approved',declined:'Declined',withdrawn:'Withdrawn'} as const;
export type LeaveBalance = {kind:LeaveKind;entitled:number;pending:number;used:number;revision:number};
export type HrStaffRecord = {
 id:string;name:string;email:string;role:string;status:'Active'|'Invited'|'Revoked';campuses:string[];
 department:string|null;designation:string;workPhone:string;joinedOn:string|null;revision:number;balances:LeaveBalance[];
};
export type LeaveRequest = {
 id:string;staffName:string;campus:string;kind:LeaveKind;startsOn:string;endsOn:string;days:number;reason:string;
 status:keyof typeof leaveStatuses;decisionNote:string;revision:number;reviewer:'principal'|'director';
};
export type HrPage<T> = {
 records:T[];hasMore:boolean;campuses:{id:string;name:string}[];periodStart:string|null;periodEnd:string|null;balances:LeaveBalance[];
};

export const staffAttendanceMarks={present:'Present',absent:'Absent',unmarked:'Unmarked'} as const;
export const staffAttendanceStatuses={...staffAttendanceMarks,on_leave:'On leave'} as const;
export type StaffAttendanceStatus=keyof typeof staffAttendanceStatuses;
export type StaffAttendanceRow={id:string;name:string;role:string;status:StaffAttendanceStatus;revision:number;editable:boolean};
export type StaffAttendanceDay={
  campuses:{id:string;name:string}[];campusId:string|null;date:string;today:string;
  counts:Record<StaffAttendanceStatus,number>;records:StaffAttendanceRow[];hasMore:boolean;
};

export const hrDocumentKinds={contract:'Contract',verification:'Police verification',certification:'Certification'} as const;
export const hrDocumentViews={reminders:'Due soon and overdue',active:'All tracked documents',archived:'Archived'} as const;
export type HrDocumentView=keyof typeof hrDocumentViews;
export type HrDocument={
  id:string;staffId:string;staffName:string;campuses:string[];kind:keyof typeof hrDocumentKinds;
  title:string;expiresOn:string;daysLeft:number;archived:boolean;revision:number;
};
export type HrDocumentPage={
  assigned:boolean;overdue:number;dueSoon:number;records:HrDocument[];hasMore:boolean;
};
