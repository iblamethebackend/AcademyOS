import type {NextRequest} from 'next/server';
import {adminSupabase} from '@/server/supabase/admin';
import {serverSupabase} from '@/server/supabase/server';
import {staffMembership} from '@/server/tenancy/staff';
import {selectedStaffWorkspace} from '@/server/auth/account-access';
import {teacherPhotoBucket,teacherPhotoExtensions,teacherPhotoPath} from '@/features/teacher/lib/profile-photo';
import {academicReply} from '@/server/http/reply';


async function changePhoto(request:NextRequest){
 const host=request.headers.get('host')||request.nextUrl.host;
 if(request.headers.get('origin')!==request.nextUrl.protocol+'//'+host)return academicReply({error:'Invalid request origin.'},403);
 try{
  const client=await serverSupabase();
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user)return academicReply({error:'Sign in again to change your profile photo.'},401);
  const body=await request.json().catch(()=>null);
  const storage=adminSupabase().storage.from(teacherPhotoBucket);
  if(request.method==='DELETE'){
   const path=teacherPhotoPath(body?.path,user.id);
   if(!path||path===user.user_metadata.teacher_photo_path)return academicReply({error:'This photo cannot be removed.'},400);
   const {error:removeError}=await storage.remove([path]);
   return removeError?academicReply({error:'The previous photo could not be removed.'},503):academicReply({ok:true});
  }

  const type=body?.type;
  if(typeof type!=='string'||!Object.hasOwn(teacherPhotoExtensions,type))return academicReply({error:'Choose a JPG, PNG or WebP photo.'},400);
  const {workspaceId}=await selectedStaffWorkspace();
  const account=await staffMembership(user.id,undefined,workspaceId,{email:user.email,requiredRole:'Teacher'});
  if(!account)return academicReply({error:'An active teacher account is required.'},403);
  const path=user.id+'/'+crypto.randomUUID()+'.'+teacherPhotoExtensions[type];
  const {data,error:signingError}=await storage.createSignedUploadUrl(path);
  if(signingError||!data)return academicReply({error:'Profile photo storage is unavailable. Contact your administrator if this continues.'},503);
  return academicReply({path,token:data.token});
 }catch{
  return academicReply({error:'Unable to connect to profile photo storage. Try again.'},503);
 }
}

export const POST=changePhoto;
export const DELETE=changePhoto;
