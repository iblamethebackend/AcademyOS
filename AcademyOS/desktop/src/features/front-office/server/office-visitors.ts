import 'server-only';

import type {NextRequest} from 'next/server';
import {academicTimezone} from '@/features/academics/lib/academic-timetable';
import {gatePassNumber,visitorHostLimit,visitorNameLimit,visitorReasonLimit,visitTimestamp} from '@/features/front-office/lib/office-visitors';
import {escapeDocumentText as escapeHtml,privatePrintDocument} from '@/server/documents/print-document';
import {isSameOrigin} from '@/server/http/request-origin';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';

const isId=(value:unknown):value is string=>typeof value==='string'&&workspaceIdPattern.test(value);
const isCampus=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=64&&
  !/[\u0000-\u001f\u007f]/.test(value);
const line=(value:unknown)=>typeof value==='string'?value.trim():'';
const validText=(value:string,max:number,pattern:RegExp)=>value.length>0&&value.length<=max&&!pattern.test(value);

function visitorError(error:unknown) {
  const {code,message}=(error??{}) as {code?:string;message?:string};
  if(code==='42501') return academicReply({error:message||'This visit is outside your campus assignment.'},403);
  if(code==='40001') return academicReply({error:message||'This visit changed. Refresh the visitor log.'},409);
  if(code==='23505') return academicReply({error:'This visit changed. Refresh the visitor log.'},409);
  if(code==='22023') return academicReply({error:message||'Check the visitor details.'},400);
  if(familyStorageMissing(error)) return academicReply({error:'The visitor log needs the school database update.'},503);
  return academicReply({error:'The visitor log could not be reached. Try again.'},503);
}

type PrintPass={school:string;campus:string;number:number;visitor:string;host:string;checkedInAt:string};

function printVisitorPass(pass:PrintPass,timezone:string) {
  const serial=gatePassNumber(pass.number);
  const checkedIn=visitTimestamp(pass.checkedInAt,timezone);
  return privatePrintDocument(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Visitor gate pass ${serial}</title>
  <style>
  *{box-sizing:border-box}body{margin:0 auto;max-width:480px;padding:24px;color:#1d1929;font:16px/1.5 system-ui,sans-serif}
  main{border:1px solid #b9b2c8;border-radius:12px;padding:24px;break-inside:avoid}h1{font-size:1.6rem;margin:16px 0 0}
  p,dt,dd{margin:0;overflow-wrap:anywhere}.number{font-size:1.35rem;font-weight:700;font-variant-numeric:tabular-nums}
  dl{display:grid;grid-template-columns:minmax(90px,auto) minmax(0,1fr);gap:6px 16px;margin:20px 0}dt{color:#625b71}
  .hint{margin-top:12px;color:#625b71}@media print{body{padding:0}.hint{display:none}}
  </style></head><body><main>
  <p><strong>${escapeHtml(pass.school)}</strong></p><p>${escapeHtml(pass.campus)}</p>
  <h1>Visitor gate pass</h1><p class="number">${serial}</p>
  <dl><dt>Visitor</dt><dd>${escapeHtml(pass.visitor)}</dd><dt>Host</dt><dd>${escapeHtml(pass.host)}</dd>
  <dt>Checked in</dt><dd>${escapeHtml(checkedIn)}</dd></dl>
  <p>Return this pass to Front Office when leaving.</p>
  </main><p class="hint">Use your browser’s Print command to print this pass.</p></body></html>`);
}

export async function readOfficeVisitors(request:NextRequest) {
  const params=request.nextUrl.searchParams;
  const workspaceId=params.get('workspaceId'),campus=params.get('campus'),pass=params.get('pass');
  const view=params.get('view')??'active',page=Number(params.get('page')??'0');
  if(!isId(workspaceId)||(campus!==null&&!isCampus(campus))||(pass!==null&&!isId(pass))||
    (view!=='active'&&view!=='history')||!Number.isInteger(page)||page<0||page>10000)
    return academicReply({error:'Choose a valid campus, visit, or page.'},400);
  try {
    const scope=await academicScope(workspaceId,'office');
    if(scope.failure)return scope.failure;
    const args={p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId};
    const timezone=academicTimezone(scope.state);
    if(pass) {
      const {data,error}=await scope.admin.rpc('academyos_read_visitor_pass',{...args,p_id:pass});
      return error?visitorError(error):printVisitorPass(data as PrintPass,timezone);
    }
    const {data,error}=await scope.admin.rpc('academyos_read_visitor_log',{
      ...args,p_campus:campus,p_history:view==='history',p_page:page,
    });
    return error?visitorError(error):academicReply({...data,timezone});
  } catch(error) {
    return visitorError(error);
  }
}

export async function changeOfficeVisitors(request:NextRequest) {
  if(!isSameOrigin(request))return academicReply({error:'Invalid request origin.'},403);
  const {workspaceId,campus,id,action,name,host,reason}=(await request.json().catch(()=>null))??{};
  if(!isId(workspaceId)||!isId(id)||!isCampus(campus)||(action!=='check_in'&&action!=='check_out'))
    return academicReply({error:'Choose a valid campus and visit.'},400);
  const visitor=line(name),contact=line(host),purpose=line(reason);
  if(action==='check_in'&&(!validText(visitor,visitorNameLimit,/[\u0000-\u001f\u007f]/)||
    !validText(contact,visitorHostLimit,/[\u0000-\u001f\u007f]/)||
    !validText(purpose,visitorReasonLimit,/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/)))
    return academicReply({error:'Enter the visitor’s name, their host, and a reason for the visit.'},400);
  try {
    const scope=await academicScope(workspaceId,'office');
    if(scope.failure)return scope.failure;
    const {data,error}=await scope.admin.rpc('academyos_change_visitor_log',{
      p_workspace:workspaceId,p_revision:scope.revision,p_actor:scope.userId,p_member:scope.memberId,
      p_campus:campus,p_id:id,p_action:action,p_name:visitor,p_host:contact,p_reason:purpose,
    });
    return error?visitorError(error):academicReply(data);
  } catch(error) {
    return visitorError(error);
  }
}
