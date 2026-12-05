'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {PanelLeft} from 'lucide-react';
import {useId,useState,useSyncExternalStore,type ReactNode} from 'react';
import {HistoryControls,TrafficLights} from '@/shared/ui/mac-chrome';
import {guideResources,guideResourceFor} from './guide-resources';
import './guide-resource-window.css';

const compactQuery = '(width < 768px)';
function subscribe(update:()=>void) {
  const query=window.matchMedia(compactQuery);
  query.addEventListener('change',update);
  return ()=>query.removeEventListener('change',update);
}

export function GuideResourceWindow({path,title,children}:{path:string;title:string;children:ReactNode}) {
  const router=useRouter();
  const navigationId=useId();
  const narrow=useSyncExternalStore(subscribe,()=>matchMedia(compactQuery).matches,()=>false);
  const [sidebar,setSidebar]=useState<boolean>();
  const expanded=sidebar??!narrow;
  const current=guideResourceFor(path);
  const toggle=()=>setSidebar(!expanded);
  const toggleLabel=expanded?'Hide Guides and tools':'Show Guides and tools';
  return <div className="mh-window-frame resource-window" data-sidebar={sidebar===undefined?'auto':sidebar?'open':'closed'}>
    <div className="mh-window-bar resource-toolbar">
      <TrafficLights onClose={()=>router.push('/')} closeLabel="Return to AcademyOS home"
        onMinimize={toggle} minimizeLabel={expanded?'Hide sidebar':'Show sidebar'}/>
      <div className="resource-history"><HistoryControls/></div>
      <p className="mh-window-title resource-window-title">{title}</p>
      <button type="button" className="mac-tool-button resource-sidebar-toggle" onClick={toggle}
        aria-label={toggleLabel} title={toggleLabel} aria-controls={navigationId} aria-expanded={expanded}><PanelLeft size={17} aria-hidden="true"/></button>
    </div>
    <div className="resource-window-layout">
      <nav id={navigationId} className="resource-sidebar" aria-label="Guides and tools">
        <p>Guides &amp; tools</p>
        <ul>
          {guideResources.map(({href,label,icon:Icon,path:slug})=><li key={slug}>
            <Link href={href} aria-current={current?.path===slug?(path===slug?'page':'location'):undefined}>
              <Icon size={16} strokeWidth={1.9} aria-hidden="true"/><span>{label}</span>
            </Link>
          </li>)}
        </ul>
      </nav>
      <div className="resource-document">{children}</div>
    </div>
  </div>;
}
