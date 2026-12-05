import type {NextRequest} from 'next/server';
import type {Member,State} from '@/features/school-setup/lib/model';
import type {SchoolDirectoryProfile} from '@/features/people/lib/school-directory';
import {adminSupabase} from '@/server/supabase/admin';
import {readConfigurationFields,withConfiguration} from '@/server/tenancy/workspace-config';
import {serverSupabase} from '@/server/supabase/server';
import {teacherPhotoBucket,teacherPhotoPath} from '@/features/teacher/lib/profile-photo';
import {memberPhotoObjectPath} from '@/features/people/lib/member-photos';
import {schoolFilesBucket} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply} from '@/server/http/reply';


export async function GET(request:NextRequest){
 const school=request.nextUrl.searchParams.get('school');
 if(!school)return academicReply({error:'Select your school to view the directory.'},400);
 try{
  const client=await serverSupabase();
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user)return academicReply({error:'Sign in to view your school directory.'},401);

  const admin=adminSupabase();
  const {data:row,error:workspaceError}=await readConfigurationFields(field=>admin.from('academyos_workspaces')
   .select(`id,owner_id,revision,${field}`).eq('slug',school).maybeSingle());
  if(workspaceError)throw workspaceError;
  const workspace=row&&await withConfiguration(row as {id:string;owner_id:string;revision:number;configuration_hash?:string|null;configuration?:unknown});
  if(!workspace)return academicReply({error:'School directory access is required.'},403);
  const state=workspace.configuration as State;
  const activeMembers=state.members.filter(member=>member.status==='Active');
  const membersById=new Map(activeMembers.map(member=>[member.id,member]));
  const matches=(invite:{member_id:string;email:string})=>membersById.get(invite.member_id)?.email.toLowerCase()===invite.email.toLowerCase();

  if(workspace.owner_id!==user.id){
   const {data:access,error}=await admin.from('academyos_invitations')
    .select('member_id,email').eq('workspace_id',workspace.id).eq('user_id',user.id).eq('status','accepted');
   if(error)throw error;
   if(!access?.some(matches))return academicReply({error:'School directory access is required.'},403);
  }

  const linkedUsers=new Map<string,string>();
  const pageSize=500;
  for(let offset=0;;offset+=pageSize){
   const {data,error}=await admin.from('academyos_invitations')
    .select('id,member_id,email,user_id').eq('workspace_id',workspace.id).eq('status','accepted')
    .order('accepted_at',{ascending:false}).order('id').range(offset,offset+pageSize-1);
   if(error)throw error;
   for(const invite of data??[]){
    if(invite.user_id&&matches(invite)&&!linkedUsers.has(invite.member_id))linkedUsers.set(invite.member_id,invite.user_id);
   }
   if(!data||data.length<pageSize)break;
  }

  const profileFor=async(member:Member)=>{
   const accountId=linkedUsers.get(member.id);
   const profile:SchoolDirectoryProfile={
    memberId:member.id,name:member.name,role:member.role,
    department:state.departments?.find(department=>department.id===member.departmentId)?.name||'',
    phone:'',bio:''
   };
   const rosterPhotoPath=memberPhotoObjectPath(member.photo,workspace.id,member.id)||'';
   if(!accountId)return {profile,photoPath:'',rosterPhotoPath};
   const {data,error}=accountId===user.id?{data:{user},error:null}:await admin.auth.admin.getUserById(accountId);
   if(error&&error.status!==404)throw error;
   const metadata=data.user?.user_metadata;
   const readText=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';
   profile.name=readText(metadata?.teacher_profile_name,100)||member.name;
   profile.phone=readText(metadata?.contact_phone,32);
   profile.bio=readText(metadata?.bio,500);
   return {profile,photoPath:teacherPhotoPath(metadata?.teacher_photo_path,accountId),rosterPhotoPath};
  };

  const entries:Awaited<ReturnType<typeof profileFor>>[]=[];
  for(let offset=0;offset<activeMembers.length;offset+=8){
   entries.push(...await Promise.all(activeMembers.slice(offset,offset+8).map(profileFor)));
  }
  const photos=entries.map(entry=>entry.photoPath).filter(Boolean);
  if(photos.length){
   const {data}=await admin.storage.from(teacherPhotoBucket).createSignedUrls([...new Set(photos)],3600);
   const signedUrls=new Map(data?.map(file=>[file.path,file.signedUrl]));
   for(const entry of entries)entry.profile.photoUrl=signedUrls.get(entry.photoPath)||undefined;
  }
  const rosterPhotos=entries.filter(entry=>!entry.profile.photoUrl&&entry.rosterPhotoPath);
  if(rosterPhotos.length){
   const {data}=await admin.storage.from(schoolFilesBucket).createSignedUrls([...new Set(rosterPhotos.map(entry=>entry.rosterPhotoPath))],3600);
   const signedUrls=new Map(data?.map(file=>[file.path,file.signedUrl]));
   for(const entry of rosterPhotos)entry.profile.photoUrl=signedUrls.get(entry.rosterPhotoPath)||undefined;
  }
  return academicReply({profiles:entries.map(entry=>entry.profile)});
 }catch{
  return academicReply({error:'The school directory is unavailable. Try again shortly.'},503);
 }
}
