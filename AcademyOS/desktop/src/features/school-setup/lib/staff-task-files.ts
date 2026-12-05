'use client';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {loadCloudWorkspace} from './cloud-workspace';
import {schoolFilesBucket,validSubmissionFile,type TaskAttachment} from '@/features/staff-shell/lib/staff-tasks';
import type {SetupFileTarget} from './school-admin';


function uploadError(error:unknown):Error{
 const detail=error&&typeof error==='object'?error as {code?:string;status?:number;statusCode?:string;message?:string}:{};
 const status=Number(detail.statusCode||detail.status),code=detail.code,message=detail.message||'';
 if(code==='NoSuchBucket'||/bucket not found/i.test(message))return new Error('School file storage is not configured. Ask your administrator to enable private file uploads.');
 if(status===401||code==='InvalidJWT')return new Error('Your upload session has expired. Sign in again, then retry the upload.');
 if(status===403||code==='AccessDenied'||/row.level security/i.test(message))return new Error('You do not have permission to upload to this school. Sign in as the school owner or ask your administrator to check file access.');
 if(status===413||code==='EntityTooLarge')return new Error('This file exceeds the school storage upload limit. Choose a smaller file.');
 if(code==='InvalidMimeType')return new Error('This file type is not allowed by school file storage. Choose a supported file.');
 return new Error('The file could not be uploaded. Check your connection and try again.');
}
function localFiles():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const request=indexedDB.open('academyos.staff-task-files.v1',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('files');
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(new Error('File storage is unavailable in this browser.'));
})}
async function saveLocal(path:string,file:File){const db=await localFiles();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('files','readwrite');tx.objectStore('files').put(file,path);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(new Error('The file could not be saved. Check available browser storage.'));tx.onabort=()=>reject(new Error('The file could not be saved.'))})}finally{db.close()}}
export async function uploadTaskFile(file:File,taskId:string,schoolSlug:string,cloud:boolean,setupTarget?:SetupFileTarget):Promise<TaskAttachment>{
 if(!validSubmissionFile(file))throw new Error('Choose a PDF, CSV, TXT, DOCX, XLSX or image file, up to 10 MB.');
 let fileId=crypto.randomUUID();
 let path=schoolSlug+'/'+taskId+'/'+fileId+'.'+file.name.split('.').pop()!.toLowerCase();
 if(cloud){
  if(!setupTarget)throw new Error('This upload requires access to a school operations workspace.');
  const workspace=await loadCloudWorkspace();
  const response=await fetch('/api/workspace/files',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...setupTarget,workspaceId:workspace.id,name:file.name,size:file.size}),
  });
  const target=await response.json();
  if(!response.ok)throw new Error(target.error||'The school file upload could not be prepared.');
  fileId=target.id;
  path=target.path;
  try{const {error}=await browserSupabase().storage.from(schoolFilesBucket).uploadToSignedUrl(path,target.token,file,{contentType:file.type||'application/octet-stream'});if(error)throw error;}
  catch(error){throw uploadError(error)}
 }
 else await saveLocal(path,file);
 return {id:fileId,name:file.name,size:file.size,type:file.type,path,storage:cloud?'cloud':'local'};
}
export async function readSchoolFile(attachment:TaskAttachment){
 let blob:Blob;
 if(attachment.storage==='cloud'){
  const response=await fetch('/api/workspace/files?'+new URLSearchParams({path:attachment.path}),{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'The school file could not be opened.');
  const file=await fetch(result.url,{cache:'no-store'});
  if(!file.ok)throw new Error('The file could not be downloaded. Check your school access and connection.');
  blob=await file.blob();
 }
 else {const db=await localFiles();try{blob=await new Promise<Blob>((resolve,reject)=>{const request=db.transaction('files').objectStore('files').get(attachment.path);request.onsuccess=()=>request.result?resolve(request.result):reject(new Error('This file is not available in this browser. Ask for a new upload.'));request.onerror=()=>reject(new Error('The file could not be read.'))})}finally{db.close()}}
 return blob;
}
export async function downloadTaskFile(attachment:TaskAttachment){
 const blob=await readSchoolFile(attachment);
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=attachment.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
