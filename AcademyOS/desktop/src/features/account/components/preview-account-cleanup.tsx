'use client';

import {useEffect} from 'react';
import {removeRetiredPreviewAccounts} from '@/features/account/lib/retired-preview-accounts';

export function PreviewAccountCleanup(){
 useEffect(()=>{
  try{removeRetiredPreviewAccounts(localStorage,sessionStorage)}catch{/* Storage may be disabled. */}
 },[]);
 return null;
}
