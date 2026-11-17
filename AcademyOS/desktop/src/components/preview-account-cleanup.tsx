'use client';

import {useEffect} from 'react';
import {removeRetiredPreviewAccounts} from '@/lib/retired-preview-accounts';

export function PreviewAccountCleanup(){
 useEffect(()=>{
  try{removeRetiredPreviewAccounts(localStorage,sessionStorage)}catch{/* Storage may be disabled. */}
 },[]);
 return null;
}
