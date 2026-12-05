import 'server-only';
import {academicReply} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

export function feeError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (familyStorageMissing(error)) return academicReply({error:'The fee ledger is waiting for the school database update.'},503);
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='23505') return academicReply({error:'This receipt or payment reference already exists for the charge.'},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23514') return academicReply({error:'Check the amount and receipt details.'},400);
  return academicReply({error:'The fee ledger could not be reached. Try again shortly.'},503);
}
