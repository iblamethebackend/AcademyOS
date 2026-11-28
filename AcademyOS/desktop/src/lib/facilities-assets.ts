import type {FacilitiesCampus} from './facilities';

export const facilitiesAssetCategories={
  av:'AV and classroom technology',electrical:'Electrical',furniture:'Furniture',
  plumbing:'Plumbing',safety:'Safety equipment',other:'Other',
} as const;
export const facilitiesAssetConditions={operational:'Operational',needs_service:'Needs service',out_of_service:'Out of service'} as const;
export const facilitiesServiceKinds={preventive:'Preventive service',inspection:'Inspection',repair:'Repair'} as const;
export const facilitiesAssetActions=['register','edit_asset','archive','restore','schedule','edit_service','complete','cancel'] as const;
export type FacilitiesAssetAction=(typeof facilitiesAssetActions)[number];
export type FacilitiesCondition=keyof typeof facilitiesAssetConditions;
export type FacilitiesAsset={
  id:string;campusId:string;tag:string;name:string;category:keyof typeof facilitiesAssetCategories;
  location:string;condition:FacilitiesCondition;archived:boolean;revision:number;nextDue:string|null;lastService:string|null;
};
export type FacilitiesService={
  id:string;campusId:string;assetId:string;assetName:string;assetRevision:number;assetCondition:FacilitiesCondition;
  tag:string;location:string;dueOn:string;kind:keyof typeof facilitiesServiceKinds;purpose:string;
  status:'scheduled'|'completed'|'cancelled';completedOn:string|null;completionNote:string|null;conditionAfter:FacilitiesCondition|null;
  revision:number;
};
export type FacilitiesAssetSummary={
  campusId:string;assets:number;outOfService:number;overdue:number;dueToday:number;upcoming:number;
};
export type FacilitiesAssetPage<T>={campuses:FacilitiesCampus[];records:T[];hasMore:boolean;today:string};
