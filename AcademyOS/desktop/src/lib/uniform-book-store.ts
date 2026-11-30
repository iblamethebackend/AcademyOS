export const uniformBookStoreRole = 'Uniform & Book Store';

export const maxStoreSizes = 24;
export const maxStoreStock = 999999;
export const maxStoreItemName = 100;
export const maxStoreSizeLabel = 32;

export function cleanUniformBookStoreLabel(value:unknown,maximum:number) {
  if (typeof value!=='string') return null;
  const label=value.trim();
  return label && label.length<=maximum && !/[\u0000-\u001f\u007f]/.test(label) ? label : null;
}

export const isUniformBookStoreCampusId=(value:unknown):value is string=>
  typeof value==='string' && value===cleanUniformBookStoreLabel(value,64);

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
  quantity: number;
  minimum: number;
  revision: number;
};

export type UniformBookStoreSnapshot = {
  campuses: {id: string; name: string}[];
  campusId: string | null;
  items: UniformBookStoreItem[];
  counts: {items: number; uniforms: number; books: number; lowStock: number};
  hasMore: boolean;
};
