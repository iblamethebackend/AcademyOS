import type {HostelCampus,HostelMeal} from './hostel';

export type HostelMessMenu={campusId:string;meal:HostelMeal;menu:string;revision:number};
export type HostelMessPlan={
  today:string;
  date:string;
  campuses:HostelCampus[];
  menus:HostelMessMenu[];
};
