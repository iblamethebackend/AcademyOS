'use client';

import {useEffect,useState} from 'react';
import type {GuardianVaccinationAlert} from '@/features/medical/lib/medical-camps';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/family/medical-room/vaccination-alerts';
const refreshInterval=30_000;

export function FamilyVaccinationAlert({link,onView}:{link:string;onView:(camp:string)=>void}) {
  const [opening,setOpening]=useState(false);
  const [saveError,setSaveError]=useState('');
  const {data,error,loading,reload}=useAcademicResource<{alert:GuardianVaccinationAlert|null}>(
    endpoint+'?'+new URLSearchParams({link}),true,
  );
  const alert=error?null:data?.alert;
  const hasAlert=!!alert;

  useEffect(()=>{
    if(opening)return;
    function refresh() {
      if(document.visibilityState==='visible')reload();
    }
    // Check displayed alerts less often, while still picking up corrections and access changes.
    const timer=window.setInterval(refresh,hasAlert?2*refreshInterval:refreshInterval);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[hasAlert,opening,reload]);

  async function view(notice:GuardianVaccinationAlert) {
    if(opening)return;
    onView(notice.campId);
    setOpening(true);setSaveError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({link,alert:notice.id})});
    } catch(caught) {
      setSaveError(caught instanceof Error?caught.message:'The notification could not be marked as viewed.');
    } finally {
      setOpening(false);
      reload();
    }
  }

  if(!alert&&!error)return null;
  return <section className="family-panel medical-room" aria-label="Vaccination alerts" data-ph-no-capture data-ph-no-record>
    {alert&&<div className="arts-assets-heading">
      <div role="status"><h2>New vaccination record</h2></div>
      <button type="button" className="button primary" disabled={opening||loading} onClick={()=>void view(alert)}>
        {opening?'Opening…':'View vaccination history'}
      </button>
    </div>}
    {(error||saveError)&&<p role="alert" className="error">{error||saveError}{' '}
      <button type="button" className="text-button" onClick={()=>{setSaveError('');reload()}}>Retry</button>
    </p>}
  </section>;
}
