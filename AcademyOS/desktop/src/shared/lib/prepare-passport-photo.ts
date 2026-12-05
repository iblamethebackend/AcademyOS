'use client';
import {passportPhotoCrop,passportPhotoSize,validMemberPhotoFile} from '@/features/people/lib/member-photos';

export async function preparePassportPhoto(file:File){
 if(!validMemberPhotoFile(file))throw new Error('Choose a JPG or PNG photo up to 5 MB.');
 const url=URL.createObjectURL(file);
 try{
  const image=new window.Image();image.src=url;
  await image.decode();
  const crop=passportPhotoCrop(image.naturalWidth,image.naturalHeight);
  const canvas=document.createElement('canvas');
  canvas.width=passportPhotoSize.width;canvas.height=passportPhotoSize.height;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Photo preparation is unavailable in this browser.');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('The photo could not be prepared.')),'image/jpeg',0.92));
  const photo=new File([blob],file.name.replace(/\.[^.]+$/,'').slice(0,120)+'-portrait.jpg',{type:'image/jpeg'});
  if(!validMemberPhotoFile(photo))throw new Error('The prepared photo is too large. Choose another image.');
  return photo;
 }catch(error){throw new Error(error instanceof Error&&error.name!=='EncodingError'?error.message:'Choose a readable JPG or PNG photo.')}
 finally{URL.revokeObjectURL(url)}
}
