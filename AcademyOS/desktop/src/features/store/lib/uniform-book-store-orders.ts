import type {UniformBookStoreCategory,UniformBookStoreItem} from './uniform-book-store';

export const maxStoreOrderItems=20;
export const maxStoreOrderQuantity=999;
export const maxStoreOrderReference=100;

export type UniformBookStoreOrderView='pending'|'fulfilled';

export type UniformBookStoreOrderInput={
  itemId:string;
  size:string|null;
  quantity:number;
};

export type UniformBookStoreOrderChoice=Pick<UniformBookStoreItem,'id'|'category'|'name'|'sizes'>;

export type UniformBookStoreOrder={
  id:string;
  reference:string;
  items:(UniformBookStoreOrderInput & {category:UniformBookStoreCategory;name:string})[];
  returnedItems:UniformBookStoreOrderInput[];
  status:UniformBookStoreOrderView;
  revision:number;
  createdAt:string;
  updatedAt:string;
};

export type UniformBookStoreOrderQueue={
  orders:UniformBookStoreOrder[];
  pendingCount:number;
  hasMore:boolean;
  timezone:string;
};
