'use client';
import {GooeySearch} from '@/shared/ui/gooey-search';
import {RainbowLoader} from '@/shared/ui/rainbow-loader';
import {useEffect,useState} from 'react';
import type {SchoolDirectoryProfile} from '@/features/people/lib/school-directory';
import type {TaskAttachment} from '@/features/staff-shell/lib/staff-tasks';
import {readSchoolFile} from '@/features/school-setup/lib/staff-task-files';
import {Modal} from '@/shared/ui/primitives';
import './school-directory.css';

const emptyProfiles:SchoolDirectoryProfile[]=[];

export function useSchoolDirectory(school:string){
 const [result,setResult]=useState<{school:string;profiles:SchoolDirectoryProfile[];error:string}|null>(null);
 const [attempt,setAttempt]=useState(0);
 const refresh=()=>setAttempt(value=>value+1);
 useEffect(()=>{
  if(!school)return;
  const controller=new AbortController();
  const query=new URLSearchParams({school});
  fetch('/api/account/school-directory?'+query,{cache:'no-store',signal:controller.signal})
   .then(async response=>{
    if(!response.ok)throw new Error('Unable to load shared profiles.');
    const {profiles}=await response.json() as {profiles:SchoolDirectoryProfile[]};
    if(!controller.signal.aborted)setResult({school,profiles,error:''});
   }).catch(()=>{
    if(!controller.signal.aborted)setResult({school,profiles:[],error:'Unable to load shared profiles.'});
   });
  return ()=>controller.abort();
 },[school,attempt]);
 useEffect(()=>{
  if(!school)return;
  const onFocus=()=>setAttempt(value=>value+1);
  window.addEventListener('focus',onFocus);
  return ()=>window.removeEventListener('focus',onFocus);
 },[school]);
 const current=result?.school===school?result:null;
 return {profiles:current?.profiles??emptyProfiles,error:current?.error||'',loading:!!school&&!current,refresh};
}

export function DirectoryAvatar({name,photoUrl,photo}:{name:string;photoUrl?:string;photo?:TaskAttachment}){
 const [uploadedUrl,setUploadedUrl]=useState('');
 useEffect(()=>{
  let active=true,url='';setUploadedUrl('');
  if(photo&&!photoUrl)void readSchoolFile(photo).then(blob=>{if(active){url=URL.createObjectURL(blob);setUploadedUrl(url)}}).catch(()=>{});
  return()=>{active=false;if(url)URL.revokeObjectURL(url)};
 },[photo,photoUrl]);
 const imageUrl=photoUrl||uploadedUrl;
 return <span className="school-directory-avatar" aria-hidden="true">
  {name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}
  {imageUrl&&<img key={imageUrl} src={imageUrl} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true}}/>}
 </span>;
}

export function DirectoryProfile({profile,onClose}:{profile:SchoolDirectoryProfile;onClose:()=>void}){
 return <Modal title={profile.name} eyebrow="School directory" className="school-directory-dialog" onClose={onClose}>
  <div className="school-directory-identity"><DirectoryAvatar name={profile.name} photoUrl={profile.photoUrl}/>
   <p>{[profile.role,profile.department].filter(Boolean).join(' · ')}</p></div>
  {profile.bio&&<div><h3>About</h3><p className="school-directory-bio">{profile.bio}</p></div>}
  {profile.phone&&<div><h3>Contact phone</h3><p>{profile.phone}</p></div>}
  {!profile.bio&&!profile.phone&&<p className="school-directory-empty">No bio or phone number has been added.</p>}
 </Modal>;
}

export function SchoolDirectory({school}:{school:string}){
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const [selected,setSelected]=useState('');
 const {profiles,error,loading,refresh}=useSchoolDirectory(open?school:'');
 const profile=profiles.find(person=>person.memberId===selected);
 const visible=profiles.filter(person=>[person.name,person.department,person.role].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 return <details className="school-directory" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>School directory</summary>
  {open&&<div className="school-directory-content">
   <div className="school-directory-controls">
    <GooeySearch type="search" aria-label="Search school directory" placeholder="Search name or department" value={query} onChange={event=>setQuery(event.target.value)}/>
    <button type="button" className="button" onClick={refresh}>Refresh</button>
   </div>
   {loading?<p role="status"><RainbowLoader size="inline"/> Loading profiles…</p>:error?<p role="alert">{error}</p>:visible.length?<ul>{visible.map(person=><li key={person.memberId}>
    <button type="button" onClick={()=>setSelected(person.memberId)}>
     <DirectoryAvatar name={person.name} photoUrl={person.photoUrl}/>
     <span><strong>{person.name}</strong><small>{person.department||person.role}</small></span>
    </button>
   </li>)}</ul>:<p>No matching people.</p>}
   {profile&&<DirectoryProfile profile={profile} onClose={()=>setSelected('')}/>}
  </div>}
 </details>;
}
