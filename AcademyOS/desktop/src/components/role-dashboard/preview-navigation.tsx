'use client';

import Link from 'next/link';
import {useSyncExternalStore} from 'react';
import {dashboardScreens,previewHref} from './model';

function subscribe(update:()=>void) {
  window.addEventListener('hashchange',update);
  return ()=>window.removeEventListener('hashchange',update);
}

export function usePreviewHash() {
  return useSyncExternalStore(subscribe,()=>window.location.hash,()=>'');
}

export function PreviewRolePicker({current}:{current:string}) {
  return <div className="preview-role-picker">
    <label>
      <span>Switch dashboard preview</span>
      <select value={current} onChange={event=>location.assign(previewHref(event.target.value))}>
        {dashboardScreens.map(screen=><option key={screen.slug} value={screen.slug}>{screen.role}</option>)}
      </select>
    </label>
    <Link href="/platform/try-now#workspace">All dashboard previews</Link>
  </div>;
}
