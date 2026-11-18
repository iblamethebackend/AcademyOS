/** UI-only navigation state. This is not authentication or an authorization boundary. */
import {findRegisteredSchool,type RegisteredSchool} from './school-registration';
import {INACTIVITY_LIMIT_MS} from './session-policy';
export const SESSION_KEY='academyos.demo-session.v1';
export type DemoSession={version:1;email:string;role:'school-admin';school:string;expiresAt:number;source:'registration'};
let memorySession:DemoSession|null=null;
function registeredSession(value:unknown):value is DemoSession{
 if(!value||typeof value!=='object')return false;
 const session=value as Partial<DemoSession>;
 return session.version===1&&session.source==='registration'&&session.role==='school-admin'&&typeof session.email==='string'&&typeof session.school==='string'&&typeof session.expiresAt==='number'&&session.expiresAt>Date.now()&&!!findRegisteredSchool(session.school,session.email);
}
export function getDemoSession():DemoSession|null{
 if(typeof window==='undefined')return null;
 let saved:DemoSession|null=null;
 for(const storage of ['sessionStorage','localStorage'] as const){try{const raw=window[storage].getItem(SESSION_KEY);if(!raw)continue;let value:unknown;try{value=JSON.parse(raw)}catch{window[storage].removeItem(SESSION_KEY);continue}if(registeredSession(value)){saved??=value}else window[storage].removeItem(SESSION_KEY)}catch{/* Storage may be disabled; use this tab's in-memory preview. */}}
 memorySession=saved||(registeredSession(memorySession)?memorySession:null);
 return memorySession;
}
export function startDemoSession(remember:boolean,owner:RegisteredSchool){
 if(!owner||!findRegisteredSchool(owner.slug,owner.email))throw new Error('Register a school preview before opening its workspace.');
 const session:DemoSession={version:1,email:owner.email,role:'school-admin',school:owner.slug,expiresAt:Date.now()+INACTIVITY_LIMIT_MS,source:'registration'};
 clearDemoSession();memorySession=session;
 try{(remember?localStorage:sessionStorage).setItem(SESSION_KEY,JSON.stringify(session));return true}catch{return false}
}
export function clearDemoSession(){memorySession=null;for(const storage of ['sessionStorage','localStorage'] as const){try{window[storage].removeItem(SESSION_KEY)}catch{/* No persistent data is available. */}}}
export function touchDemoSession(){
 const session=getDemoSession();if(!session)return false;
 const next={...session,expiresAt:Date.now()+INACTIVITY_LIMIT_MS};memorySession=next;
 for(const storage of ['sessionStorage','localStorage'] as const)try{if(window[storage].getItem(SESSION_KEY))window[storage].setItem(SESSION_KEY,JSON.stringify(next))}catch{/* The tab retains its preview session. */}
 return true;
}
export function safeDestination(value:unknown){if(value==='/dashboard')return '/workspace';return typeof value==='string'&&(value==='/register-school'||value==='/dashboard'||/^\/workspace\/departments\/[A-Za-z0-9_%.-]+$/.test(value)||/^\/workspace(?:\/(school|campuses|academics|people|departments|branding|launch|settings))?$/.test(value)||/^\/setup(?:\/(school|academics|people|branding|launch|lifecycle))?$/.test(value))?value:'/workspace'}
