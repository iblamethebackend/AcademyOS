export const uniformBookStoreRole = 'Uniform & Book Store';

export const maxStoreSizes = 24;
export const maxStoreStock = 999999;
export const maxStoreItemName = 100;
export const maxStoreSizeLabel = 32;

export type UniformBookStoreCategory = 'uniform' | 'book';
export type UniformBookStoreFilter = 'all' | UniformBookStoreCategory;

export type UniformBookStoreSize = {
  label: string;
  quantity: number;
  minimum: number;
};

export type UniformBookStoreItem = {
  id: string;
  category: UniformBookStoreCategory;
  name: string;
  sizes: UniformBookStoreSize[];
  revision: number;
};

export type UniformBookStoreSnapshot = {
  campuses: {id: string; name: string}[];
  campusId: string | null;
  items: UniformBookStoreItem[];
  counts: {items: number; uniforms: number; books: number; lowStock: number};
  hasMore: boolean;
};
