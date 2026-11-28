import type {FacilitiesCampus} from './facilities';

export const storesCategories={stationery:'Stationery',cleaning:'Cleaning supplies',uniforms:'Uniforms',other:'Other'} as const;
export const storesActions=['register','edit','receive','issue','count'] as const;
export type StoresAction=(typeof storesActions)[number];
export type StoresMovementKind='receive'|'issue'|'count';
export const storesMovementLabels={receive:'Received',issue:'Issued',count:'Stock count'} as const;
export const storesQuantityLimit=1_000_000_000;
export type StoresItem={
  id:string;campusId:string;code:string;name:string;category:keyof typeof storesCategories;
  unit:string;quantity:number;minimum:number;revision:number;
};
export type StoresMovement={
  id:string;itemId:string;campusId:string;code:string;name:string;unit:string;
  kind:StoresMovementKind;quantity:number;delta:number;balanceAfter:number;occurredOn:string;
  note:string;recordedAt:string;recordedBy:string;
};
export type StoresSummary={campusId:string;items:number;lowStock:number;outOfStock:number};
export type StoresPage<T>={campuses:FacilitiesCampus[];records:T[];hasMore:boolean;today:string};
