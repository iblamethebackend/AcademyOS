export const medicalCampKinds={vaccination:'Vaccination camp',health:'Health camp'} as const;
export const medicalCampViews={upcoming:'Upcoming',history:'Past & cancelled'} as const;
export const medicalCampActions=['schedule','reschedule','cancel'] as const;

export type MedicalCampKind=keyof typeof medicalCampKinds;
export type MedicalCampView=keyof typeof medicalCampViews;
export type MedicalCamp={
  id:string;
  campusId:string;
  kind:MedicalCampKind;
  title:string;
  venue:string;
  date:string;
  startsAt:string;
  endsAt:string;
  status:'scheduled'|'cancelled';
  revision:number;
};
export type MedicalCampPage={records:MedicalCamp[];hasMore:boolean;today:string;timezone:string};
