'use client';
import {WorkspaceRoleSwitcher} from '@/features/staff-shell/components/workspace-role-switcher';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {browserSupabase} from '@/shared/lib/supabase/browser';
import {teacherPhotoBucket,teacherPhotoExtensions,teacherPhotoLimit} from '@/features/teacher/lib/profile-photo';
import {Modal} from '@/shared/ui/primitives';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {DemoSignOut} from '@/features/account/components/demo-session-gate';
import {PasswordResetHelp} from '@/features/it/components/it-password-reset-requests';
import {ProfilePhoto} from '@/features/school-setup/components/workspace-navigation';
import {useTeacher,type TeacherAccount} from './teacher-context';

export function initials(name:string){
 const words=name.trim().split(/\s+/);
 return ((words[0]?.[0]||'')+(words.length>1?words[words.length-1][0]:'')).toLocaleUpperCase();
}

export function TeacherProfile({account,onClose}:{account:TeacherAccount;onClose:()=>void}){
 const router=useRouter(),{notify}=useTeacher();
 const formId=useId();
 const picker=useRef<HTMLInputElement>(null);
 const [photo,setPhoto]=useState<File|null>(null);
 const [preview,setPreview]=useState('');
 const [removePhoto,setRemovePhoto]=useState(false);
 const [photoError,setPhotoError]=useState('');
 const [name,setName]=useState(account.member.name),[email,setEmail]=useState(account.member.email);
 const [phone,setPhone]=useState(account.profile?.phone||''),[bio,setBio]=useState(account.profile?.bio||'');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!photo){setPreview('');return}
  const url=URL.createObjectURL(photo);
  setPreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[photo]);
 function choosePhoto(file:File|null){
  if(!file)return;
  if(!Object.hasOwn(teacherPhotoExtensions,file.type)||file.size>teacherPhotoLimit||!file.size){
   setPhotoError('Choose a JPG, PNG or WebP image up to 5 MB.');
   return;
  }
  setPhotoError('');
  setRemovePhoto(false);
  setPhoto(file);
 }
 async function save(event:FormEvent){
  event.preventDefault();
  if(busy)return;
  const displayName=name.trim();
  if(!displayName){setError('Enter your name.');return}
  const address=email.trim(),changeEmail=!account.clerkManagedEmail&&address.toLowerCase()!==account.member.email.toLowerCase();
  setBusy(true);setError('');
  try{
   const client=browserSupabase();
   const storage=client.storage.from(teacherPhotoBucket);
   const previousPath=account.profile?.photoPath;
   let uploadedPath:string|undefined;
   if(photo){
    const response=await fetch('/api/account/profile-photo',{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:photo.type})
    });
    const upload=await response.json();
    if(!response.ok)throw new Error(upload.error||'Unable to prepare your profile photo upload.');
    const {error:uploadError}=await storage.uploadToSignedUrl(upload.path,upload.token,photo,{contentType:photo.type});
    if(uploadError)throw new Error('The photo did not reach storage. Check your connection and try again.');
    uploadedPath=upload.path;
   }
   const {data,error}=await client.auth.updateUser({
    data:{
     contact_phone:phone.trim(),
     bio:bio.trim(),
     ...(displayName!==account.member.name?{teacher_profile_name:displayName}:{}),
     ...(uploadedPath||removePhoto?{teacher_photo_path:uploadedPath??null}:{})
    },
    ...(changeEmail?{email:address}:{})
   },{emailRedirectTo:location.origin+'/auth/callback?next=/teacher'});
   if(error)throw error;
   if(previousPath&&(uploadedPath||removePhoto))void fetch('/api/account/profile-photo',{
    method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:previousPath})
   }).catch(()=>{});
   notify(changeEmail&&data.user?.email?.toLowerCase()!==address.toLowerCase()
    ?'Profile saved. Check your email to confirm the new address.':'Profile saved.');
   router.refresh();onClose();
  }catch(problem){setError(problem instanceof Error?problem.message:'Unable to save your profile. Try again.');setBusy(false)}
 }
 const assignments=[
  ['School',account.school],
  ['Role',account.member.role],
  ['Department',account.department],
  ['Academic year',account.academicYear],
  ['Campuses',account.campuses.map(campus=>campus.name).join(', ')||'None assigned']
 ];
 const displayedPhoto=preview||(!removePhoto?account.profile?.photoUrl:undefined);

 return <Modal title="My profile" eyebrow="Your account" className="teacher-dialog tr-profile-editor" onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={false}>
  <div className="tr-profile-body">
  {account.hasCustomDepartment&&<a className="button" href="/staff/department">Department tools</a>}
  <WorkspaceRoleSwitcher workspaceId={account.workspaceId} currentRole={account.member.role} disabled={busy}/>
  <form id={formId} onSubmit={save} aria-busy={busy}>
   <div className="tr-profile-identity">
    <span className="ws-sidebar-avatar" aria-hidden="true">{initials(account.member.name)}{displayedPhoto&&<ProfilePhoto url={displayedPhoto}/>}</span>
    <div><strong>{account.member.name}</strong><small>{account.member.role} · {account.school}</small></div>
    <div className="tr-profile-photo-actions">
     <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event=>{
      choosePhoto(event.target.files?.[0]??null);
      event.target.value='';
     }}/>
     <button type="button" className="button" disabled={busy} onClick={()=>picker.current?.click()}>
      <Icon name="upload" size={16}/>{displayedPhoto?'Change photo':'Add photo'}
     </button>
     {(photo||(!removePhoto&&account.profile?.photoPath))&&<button type="button" className="tr-profile-remove-photo" disabled={busy} onClick={()=>{
      setPhotoError('');
      if(photo)setPhoto(null);
      else setRemovePhoto(true);
     }}>{photo?'Undo selection':'Remove photo'}</button>}
    </div>
   </div>
   {photoError&&<p className="tr-profile-photo-error" role="alert">{photoError}</p>}
   <fieldset disabled={busy}>
    <legend>Personal details</legend>
    <small className="tr-profile-wide">Your name, photo, phone number and bio are visible to your school team.</small>
    <label>Full name<input autoComplete="name" required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Phone number<input type="tel" autoComplete="tel" maxLength={32} placeholder="Add a phone number" value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <label className="tr-profile-wide">Sign-in email<input type="email" autoComplete="email" required maxLength={254} value={email} readOnly={account.clerkManagedEmail} onChange={e=>setEmail(e.target.value)}/>
     {account.clerkManagedEmail?<small>Contact your school administrator to change your sign-in email.</small>:account.profile?.pendingEmail&&<small>Awaiting email confirmation for {account.profile.pendingEmail}</small>}
    </label>
    <label className="tr-profile-wide">About me <textarea rows={3} maxLength={500} placeholder="Tell your team a little about yourself" value={bio} onChange={e=>setBio(e.target.value)}/></label>
   </fieldset>
   <details>
    <summary><Icon name="school" size={17}/><span>School assignments</span><Icon name="down" size={15}/></summary>
    <dl>{assignments.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
   </details>
   {error&&<p role="alert">{error}</p>}
  </form>
  <PasswordResetHelp workspaceId={account.workspaceId}/>
  </div>
  <div className="tr-profile-actions">
   <DemoSignOut className="button tr-profile-signout"/>
   <div>
    <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
    <button type="submit" form={formId} className="button primary" disabled={busy}>{busy?'Saving…':'Save changes'}</button>
   </div>
  </div>
 </Modal>;
}
