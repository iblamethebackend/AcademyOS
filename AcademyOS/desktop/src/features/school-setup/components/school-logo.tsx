'use client';

import {useEffect,useState,type ReactNode} from 'react';
import {readSchoolFile} from '@/features/school-setup/lib/staff-task-files';
import type {TaskAttachment} from '@/features/staff-shell/lib/staff-tasks';
import './school-logo.css';

type SchoolLogoProps={
 logo?:TaskAttachment;
 signedUrl?:string;
 preview?:File|null;
 fallback:ReactNode;
 className:string;
 color?:string;
};

export function SchoolLogo(props:SchoolLogoProps){
 return <SchoolLogoImage key={props.signedUrl||props.logo?.path} {...props}/>;
}

function SchoolLogoImage({logo,signedUrl,preview,fallback,className,color}:SchoolLogoProps){
 const [image,setImage]=useState<{url:string;source:TaskAttachment|File}|null>(null);
 const source=preview||logo;
 const [signedImageFailed,setSignedImageFailed]=useState(false);
 const url=source?(image?.source===source?image.url:undefined):signedImageFailed?undefined:signedUrl;

 useEffect(()=>{
  if(!source)return;
  let active=true;
  let objectUrl='';
  async function load(){
   try{
    const blob=preview||await readSchoolFile(logo!);
    if(!active)return;
    const type=source!.name.toLowerCase().endsWith('.png')?'image/png':'image/jpeg';
    objectUrl=URL.createObjectURL(new Blob([blob],{type}));
    setImage({url:objectUrl,source:source!});
   }catch{/* Keep the initials visible if the logo cannot be read. */}
  }
  void load();
  return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[logo,preview,source]);

 return <span className={className+' school-logo'} data-has-logo={!!url} style={!url&&color?{background:color}:undefined}>
  {url?<img src={url} alt="" onError={()=>{if(source)setImage(null);else setSignedImageFailed(true)}}/>:fallback}
 </span>;
}