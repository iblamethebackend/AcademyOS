export const alumniRole='Alumni & Outreach';
export type AlumniView='directory'|'events';
export type AlumniPerson={id:string;name:string;batch:number;email:string;phone:string;occupation:string;organisation:string;city:string;revision:number};
export type AlumniEvent={id:string;title:string;startsAt:string;endsAt:string;venue:string;description:string;status:'scheduled'|'completed'|'cancelled';revision:number};
export type AlumniSnapshot={
 campuses:{id:string;name:string}[];campusId:string|null;people:AlumniPerson[];events:AlumniEvent[];
 upcoming:AlumniEvent[];counts:{alumni:number;upcoming:number};hasMore:boolean;
};
export function alumniText(value:unknown,max:number,required=false):string|null {
 if(typeof value!=='string')return null;
 const text=value.trim();
 return text.length<=max && (!required||text.length>0) && !/[\u0000-\u001f\u007f]/.test(text)?text:null;
}
export const alumniCampus=(value:unknown):value is string=>typeof value==='string'&&value===alumniText(value,64,true);
export function alumniPayload(view:AlumniView,value:unknown) {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 const output:Record<string,string|number>={};
 const fields=view==='directory'?{name:100,email:254,phone:32,occupation:120,organisation:160,city:100}:{title:160,venue:200,description:1000};
 for(const [key,max] of Object.entries(fields)){
  const raw=input[key];
  const text=key==='description'&&typeof raw==='string'
    ? raw.trim().length<=max&&!/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/.test(raw)?raw.trim():null
    : alumniText(raw,max,key==='name'||key==='title'||key==='venue');
  if(text===null)return null;output[key]=text;
 }
 if(view==='directory'){
  if(!Number.isInteger(input.batch)||Number(input.batch)<1900||Number(input.batch)>2100)return null;
  if(output.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(output.email)))return null;
  if(output.phone&&!/^[+0-9() .-]{5,32}$/.test(String(output.phone)))return null;
  output.batch=Number(input.batch);
 }else{
  const start=input.startsAt,end=input.endsAt;
  const timestamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if(typeof start!=='string'||typeof end!=='string'||!timestamp.test(start)||!timestamp.test(end)||
   !Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start)||
   !['scheduled','completed','cancelled'].includes(String(input.status)))return null;
  output.startsAt=new Date(start).toISOString();output.endsAt=new Date(end).toISOString();output.status=String(input.status);
 }
 return output;
}
