
import 'server-only';

import {academicReply} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

export function careAlertError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501')return academicReply({error:'These care alerts are outside your assigned access.'},403);
  if(code==='40001'&&message)return academicReply({error:message},409);
  if(code==='22023')return academicReply({error:'Check the care alert details and try again.'},400);
  return academicReply({error:familyStorageMissing(error)
    ?'Care alerts are waiting for the school database update.'
    :'Care alerts could not be reached. Try again shortly.'},503);
}
