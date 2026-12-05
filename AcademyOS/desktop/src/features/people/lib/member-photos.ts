import {validCampusPhoto,validSchoolImage} from '@/features/school-setup/lib/campuses';
import type {State} from '@/features/school-setup/lib/model';
import type {TaskAttachment} from '@/features/staff-shell/lib/staff-tasks';

export const passportPhotoSize={width:350,height:450};
export const validMemberPhotoFile=validCampusPhoto;

export function validMemberPhoto(value:unknown):value is TaskAttachment|undefined{
 return value===undefined||value!==null&&validSchoolImage(value);
}

export function validMemberPhotos(state:State){
 return Array.isArray(state.members)&&state.members.every(member=>!!member&&validMemberPhoto(member.photo));
}

export function memberPhotoObjectPath(photo:unknown,workspaceId:string,memberId:string){
 if(!validMemberPhoto(photo)||photo?.storage!=='cloud')return;
 const prefix=workspaceId+'/member-'+memberId+'/';
 if(!photo.path.startsWith(prefix))return;
 if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|jpe?g)$/i.test(photo.path.slice(prefix.length)))return photo.path;
}

export function passportPhotoCrop(width:number,height:number){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('Choose a readable portrait photo.');
 const ratio=passportPhotoSize.width/passportPhotoSize.height;
 const cropWidth=Math.min(width,height*ratio),cropHeight=Math.min(height,cropWidth/ratio);
 return {x:(width-cropWidth)/2,y:(height-cropHeight)/2,width:cropWidth,height:cropHeight};
}
