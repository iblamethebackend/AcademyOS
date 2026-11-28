export const housePointLimit = 10000;
export const housePointViews = ['setup','ledger','standings'] as const;
export type HousePointView = (typeof housePointViews)[number];
export type HouseSetupAction = 'create_house'|'rename_house'|'archive_house'|'restore_house';
export type HousePointAction = HouseSetupAction|'record'|'reverse';
export type HousePeriod = 'year'|'all';
export type HouseCampus = {id:string;name:string};
export type House = {id:string;campusId:string;name:string;archived:boolean;revision:number};
export type HouseStanding = Omit<House,'revision'> & {points:number;rank:number};
export type HousePointEntry = {
  id:string;campusId:string;houseName:string;date:string;recordedAt:string;points:number;reason:string;
  reverses:string|null;reversedReason:string|null;reversed:boolean;author:string|null;
};
export type HousePointsData = {
  campuses:HouseCampus[];houses:House[];standings:HouseStanding[];records:HousePointEntry[];
  today:string;academicYear:{name:string;start:string;end:string}|null;hasMore:boolean;
};
