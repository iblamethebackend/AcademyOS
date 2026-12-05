export const sportsRole = 'Sports & Physical Education';
export const sportsEquipmentCategories = ['Ball','Net','Mat','Kit','Protective gear','Other'] as const;
export const sportsViews = ['teams','fixtures','results','roster','students','summary','bookings','director_bookings','facilities_bookings','director_rooms'] as const;
export const sportsActions = ['create_team','edit_team','add_member','remove_member','schedule_fixture','edit_fixture','record_result','cancel_fixture'] as const;
export const roomKinds = {hall:'Hall',room:'Room'} as const;
export const roomActivities = {school_event:'School event',meeting:'Meeting',room_maintenance:'Maintenance'} as const;
export const venueKinds = {ground:'Ground',court:'Court',indoor:'Indoor space',...roomKinds} as const;
export const bookingActivities = {pe:'PE lesson',training:'Training',event:'Event',maintenance:'Maintenance'} as const;
export const sportsBookingActions = ['register_venue','book_venue','edit_booking','cancel_booking'] as const;
export type SportsBookingAction = (typeof sportsBookingActions)[number];
export type SportsAction = (typeof sportsActions)[number];
export const sportsCalendarChanged = 'academyos:sports-calendar-changed';

export type SportsTeam = {id:string;campusId:string;name:string;sport:string;revision:number;size:number};
export type SportsRosterMember = {id:string;name:string|null};
export type SportsStudent = {id:string;name:string;reference:string};
export type SportsFixture = {
  id:string;campusId:string;teamId:string;teamName:string;sport:string;opponent:string;venue:string;
  date:string;startsAt:string;endsAt:string;status:'scheduled'|'completed'|'cancelled';result:string|null;revision:number;
};
export type SportsCampusSummary = {
  campusId:string;teams:number;participants:number;scheduled:number;awaitingResults:number;
  completed:number;onLoan:number;needsRepair:number;
};
export type SportsPage<T> = {records:T[];campuses:{id:string;name:string}[];hasMore:boolean;today:string};

export type SportsVenue = {id:string;campusId:string;name:string;kind:keyof typeof venueKinds};
type SportsSlot = {id:string;campusId:string;venueId:string;venue:string;date:string;startsAt:string;endsAt:string;title:string|null};
export type SportsBooking = SportsSlot & {activity:keyof typeof bookingActivities|keyof typeof roomActivities;revision:number};
export type SportsCalendar = {
  day:string;campuses:SportsPage<never>['campuses'];venues:SportsVenue[];hasMore:boolean;
  records:(SportsBooking | (SportsSlot & {activity:'fixture';revision:null}))[];
};
