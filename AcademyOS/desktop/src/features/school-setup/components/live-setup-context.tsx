'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {initialState,id,type State} from '@/features/school-setup/lib/model';
import {loadCloudWorkspace,workspaceRequest,type CloudWorkspace} from '@/features/school-setup/lib/cloud-workspace';
import {WorkspaceLoading} from '@/shared/ui/workspace-loading';
import {SetupContext,type SetupStore} from './setup-context';
import {useWorkspaceChanges} from '@/shared/hooks/change-feed-provider';
import {configChange} from '@/shared/lib/change-feed';
export function LiveSetupProvider({children,initialWorkspace}:{children:ReactNode;initialWorkspace?:CloudWorkspace|null}){
 // The owner layout already read the school on the server; start from it instead of fetching again.
 const [state,setState]=useState<State>(()=>initialWorkspace?.configuration??initialState),[attempt,setAttempt]=useState(0),[ready,setReady]=useState(!!initialWorkspace),[error,setError]=useState(''),[toast,notify]=useState(''),[saving,setSaving]=useState(false);const workspaceId=useRef(initialWorkspace?.id??''),revision=useRef(initialWorkspace?.revision??0),queue=useRef(Promise.resolve()),latest=useRef(state),failed=useRef(false);
 const [lockedDepartmentIds,setLockedDepartmentIds]=useState<string[]>(initialWorkspace?.lockedDepartmentIds??[]);
 const preloaded=useRef(!!initialWorkspace);
 function syncCloud(workspace:CloudWorkspace){
  workspaceId.current=workspace.id;
  revision.current=workspace.revision;
  latest.current=workspace.configuration;
  setState(workspace.configuration);
  setLockedDepartmentIds(workspace.lockedDepartmentIds??[]);
 }
 useEffect(()=>{if(preloaded.current){preloaded.current=false;return}let active=true;const controller=new AbortController();setError('');const timeout=setTimeout(()=>controller.abort(),20000);loadCloudWorkspace(controller.signal).then(w=>{if(active){syncCloud(w);setReady(true)}}).catch(e=>{if(active)setError(controller.signal.aborted?'The connection is taking too long. Please check your connection and try again.':e.message)}).finally(()=>clearTimeout(timeout));return()=>{active=false;clearTimeout(timeout);controller.abort()}},[attempt]);
 useEffect(()=>{if(toast){const timer=setTimeout(()=>notify(''),4000);return()=>clearTimeout(timer)}},[toast]);
 // Another session saved the school configuration: pick it up quietly unless a local save is pending.
 useWorkspaceChanges([configChange],()=>{
  if(!ready||failed.current||latest.current!==state||saving)return;
  loadCloudWorkspace().then(w=>{if(w.id===workspaceId.current&&w.revision>revision.current&&!failed.current&&latest.current===state)syncCloud(w)}).catch(()=>{});
 });
 function update(change:(s:State)=>State,message:string,invalidate=true){if(failed.current){notify('Reload the workspace before making further changes.');return}const current=latest.current,next=change(current);const value={...next,checks:invalidate?[]:next.checks,activated:invalidate?false:next.activated,activity:[{id:id(),text:message},...current.activity].slice(0,20)};latest.current=value;setState(value);setSaving(true);queue.current=queue.current.then(async()=>{if(failed.current)return;try{const result=await workspaceRequest<{revision:number}>('PATCH',{workspaceId:workspaceId.current,state:value,revision:revision.current});revision.current=result.revision;notify(message)}catch(e){failed.current=true;setError((e as Error).message)}finally{if(latest.current===value||failed.current)setSaving(false)}})}
 const store:SetupStore={state,ready,storageError:!!error,toast,notify,update,reset:()=>notify('Cloud workspaces cannot be reset to demo data.'),cloud:true,saving,workspaceId:workspaceId.current,revision:revision.current,lockedDepartmentIds,syncCloud};
 if(!ready)return <WorkspaceLoading key={attempt} error={error} noWorkspace={error==='No school workspace is linked to this account.'} onRetry={()=>setAttempt(value=>value+1)}/>;
 return <SetupContext.Provider value={store}>{error&&<div className="storage-banner" role="alert">{error} <button onClick={()=>location.reload()}>Reload school workspace</button></div>}{children}</SetupContext.Provider>
}
