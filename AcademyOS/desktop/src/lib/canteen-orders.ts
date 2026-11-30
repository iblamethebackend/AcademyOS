import type {CanteenAllergen} from './canteen';

export type CanteenOrderStudent = {id:string;name:string;reference:string|null};
export type CanteenOrderReview = {
  id:string;
  unclassified:boolean;
  items:{position:number;name:string;matches:CanteenAllergen[];unverified:boolean}[];
};
export type CanteenOrderSave = {saved:true}|{saved:false;review:CanteenOrderReview};

export const canteenOrderStatuses = {
  pending: 'Pending',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const;

export type CanteenOrderStatus = keyof typeof canteenOrderStatuses;
export type CanteenOrderView = 'open' | 'closed';
export type CanteenOrderItem = {name: string; quantity: number};

export const maxCanteenOrderLines = 20;
export const maxCanteenOrderQuantity = 999;

export type CanteenOrder = {
  id: string;
  reference: string;
  items: CanteenOrderItem[];
  status: CanteenOrderStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type CanteenOrderQueue = {
  orders: CanteenOrder[];
  openCount: number;
  hasMore: boolean;
  timezone: string;
};
