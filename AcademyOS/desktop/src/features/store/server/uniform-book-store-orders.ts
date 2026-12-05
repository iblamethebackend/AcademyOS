import 'server-only';
import {academicReply} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

export function uniformBookStoreOrderError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='42501') return academicReply({error:'Choose a campus assigned to you.'},403);
  if (code==='40001') return academicReply({error:message||'The order or catalogue changed. Refresh and try again.'},409);
  if (code==='22023' || code==='23514' || code==='23502')
    return academicReply({error:'Check the order reference, catalogue items, sizes and quantities.'},400);
  if (familyStorageMissing(error))
    return academicReply({error:'Store orders will be available after the database update.'},503);
  return academicReply({error:'Store orders could not be reached. Try again shortly.'},503);
}
