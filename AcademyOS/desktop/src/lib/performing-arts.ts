export const performingArtsRole = 'Performing Arts';
export const assetCategories = ['Instrument','Costume','Prop','Stage equipment'] as const;
export const assetConditions = {good:'Good',worn:'Worn',needs_repair:'Needs repair'} as const;
export const assetViews = {assets:'Asset register',loans:'On loan',overdue:'Overdue',repairs:'Needs repair',returns:'Returns'} as const;
export const assetActions = ['add','edit','checkout','return','condition'] as const;
export const borrowerKinds = ['student','staff'] as const;
export type AssetAction = typeof assetActions[number];
export type AssetView = keyof typeof assetViews;
export type AssetCondition = keyof typeof assetConditions;
export type AssetCampus = {id:string;name:string};
export type AssetBorrower = {id:string;name:string;reference:string};
export type BorrowerKind = typeof borrowerKinds[number];
export type DepartmentAsset = {
  id:string;campusId:string;name:string;code:string;category:string;location:string;
  condition:AssetCondition;conditionNote:string|null;onLoan:boolean;revision:number;nextReservedOn:string|null;
};
export type DepartmentAssetLoan = {
  id:string;campusId:string;name:string;code:string;borrowerName:string;borrowerKind:BorrowerKind;
  issuedOn:string;dueOn:string;conditionOut:AssetCondition;returnedOn:string|null;conditionIn:AssetCondition|null;
  returnNote:string|null;overdue:boolean;
};
export type AssetPage<T> = {records:T[];campuses:AssetCampus[];hasMore:boolean;today:string};

export const ensembleKinds = ['Choir','Band','Dance','Drama','Other'] as const;
export const ensembleActions = ['create','edit','add_member','remove_member'] as const;
export type EnsembleAction = typeof ensembleActions[number];
export type Ensemble = {
  id:string;campusId:string;name:string;kind:typeof ensembleKinds[number];active:boolean;revision:number;size:number;
};
export type EnsembleMember = {id:string;name:string|null};
export type EnsemblePage<T> = {records:T[];campuses:AssetCampus[];hasMore:boolean};

export const rehearsalActions = ['add_room','schedule','reschedule','cancel'] as const;
export type RehearsalAction = typeof rehearsalActions[number];
export type RehearsalRoom = {id:string;name:string;campusId:string};
export type Rehearsal = {
  id:string;roomId:string;title:string;group:string;date:string;startsAt:string;endsAt:string;revision:number;cancelled:boolean;ensembleId:string|null;
};
export type RehearsalWeek = AssetPage<Rehearsal> & {rooms:RehearsalRoom[];from:string;through:string};

export function cleanArtsText(value:unknown,max:number,min=1) {
  if (typeof value!=='string') return undefined;
  const clean=value.trim();
  return clean.length>=min && clean.length<=max && !/[\u0000-\u001f\u007f]/.test(clean)?clean:undefined;
}
