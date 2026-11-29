export const staffLabViews = {bookings:'Schedule',equipment:'Equipment',practicals:'Practicals',issues:'Issue register'} as const;
export type LabView = keyof typeof staffLabViews;
export const teacherLabActions = ['request_booking','cancel_booking'] as const;
export const staffLabActions = ['add_room','approve_booking','decline_booking','add_equipment','save_practical','restock','issue','record_return'] as const;
export const computerLabActions = ['add_room','approve_booking','decline_booking'] as const;
export type LabAction = typeof teacherLabActions[number] | typeof staffLabActions[number];

export type LabRoom = {id:string;name:string;campusId:string};
export type LabCampus = {id:string;name:string};
export type LabClass = {id:string;name:string;campusId:string;grade:string};
export type LabRequirement = {id:string;name:string;code:string;quantity:number;available?:number;issued?:number};
export type LabPractical = {
  id:string;roomId:string;title:string;syllabus:string;grade:string;active:boolean;revision:number;equipment:LabRequirement[];
};
export type LabBooking = {
  id:string;roomId:string;roomName:string;className:string;teacherName:string;title:string;date:string;
  startsAt:string;endsAt:string;status:'pending'|'approved'|'declined'|'cancelled';declineReason:string|null;canCancel:boolean;
  practical?:Pick<LabPractical,'id'|'syllabus'|'equipment'|'revision'>;
};
export type LabEquipment = {id:string;roomId:string;name:string;code:string;quantity:number;available:number;minimum:number};
export type LabIssue = {
  id:string;roomId:string;className:string;bookingTitle:string;equipmentName:string;
  quantity:number;damaged:number|null;damageNote:string|null;issuedOn:string;returnedOn:string|null;
};
export type LabPage = {
  rooms:LabRoom[];campuses:LabCampus[];classes:LabClass[];grades:string[];today:string;
  bookings:LabBooking[];equipment:LabEquipment[];issues:LabIssue[];practicals:LabPractical[];hasMore:boolean;
  computerSummary?:{todayBookings:number;pending:number}|null;
};
