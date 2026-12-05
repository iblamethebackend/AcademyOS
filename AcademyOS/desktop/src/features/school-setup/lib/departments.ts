import {validBookingResources,validCustomTools,validPipelineStages,validRequestApproverIds} from '@/features/custom-department/lib/custom-department';
import {departmentTemplates,departmentTemplate,type DepartmentRecord} from './department-workspaces';
// Departments are school-owned configuration; account roles remain separate.
export function validDepartmentConfiguration(value:unknown):boolean{
 if(!value||typeof value!=='object')return false;
 const state=value as {departments?:unknown;campuses?:unknown;members?:unknown;departmentRecords?:unknown};
 if(state.departments!==undefined&&!Array.isArray(state.departments))return false;
 const departments=(state.departments||[]) as unknown[];
 if(departments.length>100)return false;
 const ids=new Set<string>(),names=new Set<string>();
 const campusIds=new Set<string>(Array.isArray(state.campuses)?state.campuses.map(campus=>campus?.id):[]);
 for(const item of departments){
  if(!item||typeof item!=='object')return false;
  const department=item as {id?:unknown;name?:unknown;description?:unknown;templateId?:unknown;customTools?:unknown;bookingResources?:unknown;pipelineStages?:unknown;requestApproverIds?:unknown};
  if(typeof department.id!=='string'||!department.id||department.id.length>64||ids.has(department.id))return false;
  if(typeof department.name!=='string'||department.name.trim().length<2||department.name.length>60)return false;
  if(typeof department.description!=='string'||department.description.length>240)return false;
  if(department.templateId!==undefined&&!departmentTemplates.some(t=>t.id===department.templateId))return false;
  if(department.customTools!==undefined&&(department.templateId!=='custom'||!validCustomTools(department.customTools)))return false;
  if(department.bookingResources!==undefined&&(department.templateId!=='custom'||!validBookingResources(department.bookingResources,campusIds)))return false;
  if(department.pipelineStages!==undefined&&(department.templateId!=='custom'||!validPipelineStages(department.pipelineStages)))return false;
  if(validCustomTools(department.customTools)&&department.customTools.pipeline&&!department.pipelineStages)return false;
  if(department.requestApproverIds!==undefined&&(department.templateId!=='custom'||!validRequestApproverIds(department.requestApproverIds)))return false;
  const name=department.name.trim().replace(/\s+/g,' ').toLowerCase();if(names.has(name))return false;
  ids.add(department.id);names.add(name);
 }
 if(!Array.isArray(state.members)||!state.members.every(member=>member&&typeof member==='object'&&(!('departmentId' in member)||member.departmentId===undefined||(typeof member.departmentId==='string'&&ids.has(member.departmentId)))))return false;
 if(state.departmentRecords===undefined)return true;
 if(!Array.isArray(state.departmentRecords)||state.departmentRecords.length>1500)return false;
 const recordIds=new Set<string>();
 for(const value of state.departmentRecords){
  if(!value||typeof value!=='object')return false;
  const r=value as DepartmentRecord;
  if(typeof r.id!=='string'||!r.id||r.id.length>64||recordIds.has(r.id))return false;
  recordIds.add(r.id);
  const department=(departments as {id:string;name:string;templateId?:string}[]).find(d=>d.id===r.departmentId);
  if(!department)return false;
  const module=departmentTemplate(department).modules.find(m=>m.id===r.moduleId);
  if(!module||!module.statuses.includes(r.status)||typeof r.title!=='string'||!r.title.trim()||r.title.length>100||typeof r.notes!=='string'||r.notes.length>2000)return false;
  if(typeof r.ownerId!=='string'||r.ownerId.length>64)return false;
  if(typeof r.dueDate!=='string'||(r.dueDate&&!validDate(r.dueDate))||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt)))return false;
  if(!r.values||typeof r.values!=='object'||Array.isArray(r.values)||Object.keys(r.values).some(key=>!module.fields.some(f=>f.key===key)))return false;
  for(const f of module.fields){const input=Object.hasOwn(r.values,f.key)?r.values[f.key]:'';if(typeof input!=='string'||input.length>400||(f.required&&!input.trim()))return false;if(!input)continue;if(f.type==='money'&&(!/^\d+$/.test(input)||!Number.isSafeInteger(Number(input))||Number(input)>1e12))return false;if(f.type==='number'&&(!/^\d+$/.test(input)||Number(input)>1000000))return false;if(f.type==='date'&&!validDate(input))return false;}
 }
 return true;
}
function validDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value}
