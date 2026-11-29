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
