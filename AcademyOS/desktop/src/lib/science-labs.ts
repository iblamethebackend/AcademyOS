export const staffLabViews = {bookings:'Schedule',equipment:'Equipment',issues:'Issue register'} as const;
export type LabView = keyof typeof staffLabViews;
export const teacherLabActions = ['request_booking','cancel_booking'] as const;
export const staffLabActions = ['add_room','approve_booking','decline_booking','add_equipment','restock','issue','record_return'] as const;
export type LabAction = typeof teacherLabActions[number] | typeof staffLabActions[number];

export type LabRoom = {id:string;name:string;campusId:string};
export type LabCampus = {id:string;name:string};
export type LabClass = {id:string;name:string;campusId:string};
export type LabBooking = {
  id:string;roomId:string;roomName:string;className:string;teacherName:string;title:string;date:string;
  startsAt:string;endsAt:string;status:'pending'|'approved'|'declined'|'cancelled';declineReason:string|null;canCancel:boolean;
};
export type LabEquipment = {id:string;roomId:string;name:string;code:string;quantity:number;available:number;minimum:number};
export type LabIssue = {
  id:string;roomId:string;className:string;bookingTitle:string;equipmentName:string;
  quantity:number;damaged:number|null;damageNote:string|null;issuedOn:string;returnedOn:string|null;
};
export type LabPage = {
  rooms:LabRoom[];campuses:LabCampus[];classes:LabClass[];today:string;
  bookings:LabBooking[];equipment:LabEquipment[];issues:LabIssue[];hasMore:boolean;
};
