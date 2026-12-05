import type {State} from '@/features/school-setup/lib/model';

const retiredEmails=new Set(['ananya@greenfield.example','priya@greenfield.example']);
const sessionKey='academyos.demo-session.v1';
const legacyWorkspaceKey='academyos.desktop.setup.v1';

/** Remove only the old built-in fixtures; registered and cloud workspace keys are untouched. */
export function removeRetiredPreviewAccounts(local:Storage,session:Storage){
 for(const storage of [session,local]){
  try{
   const raw=storage.getItem(sessionKey);if(!raw)continue;
   const value=JSON.parse(raw);
   if(value?.school==='greenfield'&&value.source!=='registration'&&retiredEmails.has(value.email))storage.removeItem(sessionKey);
  }catch{/* Retry on the next visit if browser storage is unavailable. */}
 }
 try{
  const raw=local.getItem(legacyWorkspaceKey);if(!raw)return;
  const state=JSON.parse(raw) as State;
  if(state?.version!==1||state.school?.slug!=='greenfield'||!Array.isArray(state.members)||!Array.isArray(state.campuses))return;
  const removed=new Set(state.members.filter(member=>retiredEmails.has(member.email)).map(member=>member.id));
  if(!removed.size)return;
  state.members=state.members.filter(member=>!removed.has(member.id));
  state.campuses=state.campuses.map(campus=>({...campus,
   ...(campus.staffIds?{staffIds:campus.staffIds.filter(id=>!removed.has(id))}:{}),
   ...(campus.inChargeId&&removed.has(campus.inChargeId)?{inChargeId:undefined}:{}),
  }));
  if(Array.isArray(state.staffTasks))state.staffTasks=state.staffTasks.filter(task=>!removed.has(task.memberId));
  if(Array.isArray(state.activity))state.activity=state.activity.filter(item=>!/\b(?:Ananya Shah|Priya Menon)\b/.test(item.text));
  local.setItem(legacyWorkspaceKey,JSON.stringify(state));
 }catch{/* Invalid or unavailable storage must not prevent the application from opening. */}
}
