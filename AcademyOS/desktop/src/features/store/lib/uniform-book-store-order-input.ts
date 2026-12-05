import {cleanUniformBookStoreLabel,maxStoreSizeLabel} from './uniform-book-store';
import {maxStoreOrderItems,maxStoreOrderQuantity,type UniformBookStoreOrderInput} from './uniform-book-store-orders';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
const isUuid=(value:unknown):value is string=>typeof value==='string' && workspaceIdPattern.test(value);

export function parseUniformBookStoreOrderLines(value:unknown):UniformBookStoreOrderInput[]|null {
  if (!Array.isArray(value) || !value.length || value.length>maxStoreOrderItems) return null;
  const lines:UniformBookStoreOrderInput[]=[];
  const distinctLines=new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry!=='object' || Array.isArray(entry)) return null;
    const {itemId,quantity}=entry;
    const size=entry.size===null?null:cleanUniformBookStoreLabel(entry.size,maxStoreSizeLabel);
    if (!isUuid(itemId) || (entry.size!==null && !size) || typeof quantity!=='number'
      || !Number.isInteger(quantity) || quantity<1 || quantity>maxStoreOrderQuantity) return null;
    const canonicalId=itemId.toLowerCase();
    const key=canonicalId+':'+(size?.toLowerCase()??'');
    if (distinctLines.has(key)) return null;
    distinctLines.add(key);
    lines.push({itemId:canonicalId,size,quantity});
  }
  return lines;
}
