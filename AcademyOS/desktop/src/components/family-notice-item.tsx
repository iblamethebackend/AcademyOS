'use client';

import {useRef,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {FamilyNoticeReceipt,FamilyPortalNotice} from '@/lib/family-portals';
import {dateLabel} from '@/lib/teacher/model';
import {Badge} from './ui';
import {academicRequest} from './use-academic-resource';

type Action='read'|'acknowledge';

export function FamilyNoticeItem({notice,link,showYear,onReceipt}:{
  notice:FamilyPortalNotice;link:string;showYear:boolean;onReceipt:(receipt:FamilyNoticeReceipt)=>void;
}) {
  const [busy,setBusy]=useState<Action|null>(null);
  const summary=useRef<HTMLElement>(null);
  const [failure,setFailure]=useState<{action:Action;message:string}|null>(null);

  async function record(action:Action) {
    if (busy || (action==='read' ? notice.readAt : notice.acknowledgedAt)) return;
    setBusy(action);
    setFailure(null);
    try {
      const result=await academicRequest<FamilyNoticeReceipt>('/api/family',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
        body:JSON.stringify({link,notice:notice.id,action}),
      });
      onReceipt(result);
      if(action==='acknowledge')summary.current?.focus({preventScroll:true});
    } catch (error) {
      setFailure({action,message:error instanceof Error&&error.name!=='TimeoutError'
        ?error.message:'Could not save your response. Try again.'});
    } finally {
      setBusy(null);
    }
  }

  return <li className="family-notice-item">
    <details onToggle={event=>{if(event.currentTarget.open)void record('read')}}>
      <summary ref={summary}>
        <span><strong>{notice.title}</strong><small><time dateTime={notice.date}>{dateLabel(notice.date,showYear?{day:'numeric',month:'short',year:'numeric'}:undefined)}</time></small></span>
        <span className="family-notice-indicators">
          <span aria-live="polite"><Badge tone={notice.readAt?'neutral':'notice-new'}>{
            notice.acknowledgedAt?'Acknowledged':notice.readAt?'Read':'New'
          }</Badge></span>
          <ChevronDown size={16} aria-hidden="true"/>
        </span>
      </summary>
      <p className="family-long">{notice.body}</p>
      {!notice.acknowledgedAt&&<div className="family-notice-response">
        <button className="button" type="button" disabled={!!busy} onClick={()=>void record('acknowledge')}>
          {busy==='acknowledge'?'Acknowledging…':'Acknowledge notice'}
        </button>
        {failure&&<p role="alert" className="error">{failure.message}{' '}
          {failure.action==='read'&&<button className="text-button" type="button" onClick={()=>void record('read')}>Retry</button>}
        </p>}
      </div>}
    </details>
  </li>;
}
