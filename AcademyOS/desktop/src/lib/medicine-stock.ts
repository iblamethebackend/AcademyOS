export const medicineStockFilters={all:'All medicines',low:'Low stock',expiring:'Expiring soon',expired:'Expired'} as const;
export type MedicineStockFilter=keyof typeof medicineStockFilters;

export const medicineStockActions=['add_medicine','edit_medicine','add_batch','edit_batch'] as const;
export type MedicineStockAction=(typeof medicineStockActions)[number];
export const medicineQuantityLimit=1_000_000_000;
export type MedicineStockItem={
  id:string;campusId:string;name:string;unit:string;minimum:number;revision:number;
  available:number;expiring:number;expired:number;
};
export type MedicineBatch={
  id:string;code:string;quantity:number;expiresOn:string;revision:number;status:'current'|'expiring'|'expired';
};
export type MedicineStockPage<T>={records:T[];hasMore:boolean;today:string};
export type MedicineRegisterPage=MedicineStockPage<MedicineStockItem> & {counts:Record<Exclude<MedicineStockFilter,'all'>,number>};
