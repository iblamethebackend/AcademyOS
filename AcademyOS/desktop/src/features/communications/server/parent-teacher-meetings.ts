import 'server-only';

import {academicReply} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

export function ptmError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if (code==='23P01') return academicReply({error:'This time overlaps another meeting or slot. Choose a different time.'},409);
  if (code==='40001'||code==='40P01') return academicReply({error:code==='40001'&&message||'The meeting list changed. Refresh and try again.'},409);
  if (code==='42501') return academicReply({error:message||'This meeting slot is unavailable.'},403);
  if (code==='22023') return academicReply({error:message||'Check the meeting details.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Meetings are waiting for the school database update.'},503);
  return academicReply({error:'Parent–teacher meetings could not be reached. Try again.'},503);
}
