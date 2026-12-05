export const hostelRole='Hostel & meals';
export const hostelMeals={breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner'} as const;
export type HostelMeal=keyof typeof hostelMeals;
export function isHostelMeal(value:unknown):value is HostelMeal {
  return typeof value==='string' && Object.hasOwn(hostelMeals,value);
}
export const hostelBedFilters={all:'All beds',occupied:'Occupied',free:'Free'} as const;
export type HostelBedFilter=keyof typeof hostelBedFilters;

export type HostelCampus={id:string;name:string};
export type HostelRoom={id:string;campusId:string;name:string;total:number;occupied:number;free:number};
export type HostelBed={id:string;label:string;assignmentId:string|null;studentName:string|null;reference:string|null};
export type HostelStudent={id:string;name:string;reference:string;assigned:boolean};
export type HostelPage<T>={records:T[];hasMore:boolean};
export type HostelRegister=HostelPage<HostelRoom>&{
  campuses:HostelCampus[];
  counts:{rooms:number;beds:number;occupied:number;free:number};
};
