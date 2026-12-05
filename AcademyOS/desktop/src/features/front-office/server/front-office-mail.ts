import 'server-only';

import type {NextRequest} from 'next/server';
import {mailDirections,mailFollowUpFilters,mailLimits} from '@/features/front-office/lib/front-office-mail';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const singleLine=/[\u0000-\u001f\u007f]/;
const multiLine=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const isCampus=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=64&&!singleLine.test(value);
const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const isDate=(value:unknown):value is string=>validTaskDate(value)&&value>='1900-01-01'&&value<='2100-12-31';
const isMailDirection=(value:unknown)=>typeof value==='string'&&Object.hasOwn(mailDirections,value);
const invalid=(error:string)=>academicReply({error},400);

function mailError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:message||'This correspondence is outside your campus assignment.'},403);
  if(code==='40001') return academicReply({error:message||'The correspondence changed. Refresh and try again.'},409);
  if(code==='22023') return invalid(message||'Check the correspondence details.');
  if(code==='22007'||code==='22008'||code==='23514') return invalid('Check the correspondence and follow-up dates.');
  if(familyStorageMissing(error)) return academicReply({error:'The mail register needs the school database update.'},503);
  return academicReply({error:'The mail register could not be reached. Try again.'},503);
}

export async function handleOfficeMail(request:NextRequest) {
  if(!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const payload=await request.json().catch(()=>null);
  const {workspaceId,campus,action}=payload??{};
  if(!isId(workspaceId)||!['read','add','schedule','complete'].includes(action)||
    (action==='read'&&campus==null?false:!isCampus(campus))) return invalid('Choose a valid campus and register action.');
  try {
    const scope=await academicScope(workspaceId,'office');
    if(scope.failure)return scope.failure;
    const args={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,p_campus:campus??null};
    if(action==='read') {
      const {direction,followUp,query,page}=payload;
      if((direction!=='all'&&!isMailDirection(direction))||typeof followUp!=='string'||!Object.hasOwn(mailFollowUpFilters,followUp)||
        typeof query!=='string'||query.length>mailLimits.query||singleLine.test(query)||
        !Number.isInteger(page)||page<0||page>10000) return invalid('Choose a valid register filter and page.');
      const {data,error}=await scope.admin.rpc('academyos_read_front_office_mail',{
        ...args,p_direction:direction,p_follow_up:followUp,p_query:query.trim(),p_page:page,
      });
      return error?mailError(error):academicReply(data);
    }

    const {id,expected,direction,date,followUpDueOn:due}=payload;
    if(!isId(id)||!Number.isInteger(expected)||expected<0||expected>2147483646||(action==='add')!==(expected===0)) {
      return invalid('Choose a valid correspondence entry.');
    }
    const reference=text(payload.reference),correspondent=text(payload.correspondent),subject=text(payload.subject);
    const note=text(payload.followUpNote);
    if(action==='add'&&(!isMailDirection(direction)||!isDate(date)||
      !reference||reference.length>mailLimits.reference||singleLine.test(reference)||
      !correspondent||correspondent.length>mailLimits.correspondent||singleLine.test(correspondent)||
      !subject||subject.length>mailLimits.subject||singleLine.test(subject))) {
      return invalid('Enter a reference, sender or recipient, subject, and mail date.');
    }
    if(action!=='complete'&&((due!=null&&!isDate(due))||(due==null&&(action==='schedule'||note))||
      note.length>mailLimits.followUpNote||multiLine.test(note))) {
      return invalid('Choose a follow-up date and keep the note within 400 characters.');
    }
    const {error}=await scope.admin.rpc('academyos_change_front_office_mail',{
      ...args,p_id:id,p_action:action,p_expected:expected,
      p_values:action==='complete'?null:{direction,date,reference,correspondent,subject,followUpDueOn:due??null,followUpNote:note},
    });
    return error?mailError(error):academicReply({saved:true});
  }catch(error){
    return mailError(error);
  }
}
