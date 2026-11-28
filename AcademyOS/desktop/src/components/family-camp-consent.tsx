'use client';

import {useState} from 'react';
import {consentLabels,type ConsentDecision,type GuardianConsentCamp} from '@/lib/medical-camps';
import {dateLabel} from '@/lib/teacher/model';
import {Badge} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';

const endpoint='/api/family/medical-room/camp-consent';

export function FamilyCampConsent({link,child}:{link:string;child:string}) {
  const camps=useAcademicResource<{records:GuardianConsentCamp[]}>(endpoint+'?'+new URLSearchParams({link}),true);
  const [saving,setSaving]=useState('');
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');

  async function respond(camp:GuardianConsentCamp,decision:ConsentDecision) {
    if(saving||camps.loading)return;
    setSaving(camp.id);setFailure('');setNotice('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        link,camp:camp.id,campRevision:camp.revision,responseRevision:camp.responseRevision,decision,
      })});
      setNotice('You '+decision+' vaccination for '+child+' at '+camp.title+'.');
    } catch(error) {
      setFailure(error instanceof Error?error.message:'Your response could not be saved.');
    } finally {setSaving('');camps.reload()}
  }

  return <section className="family-panel medical-room" id="family-camp-consent" aria-labelledby="family-consent-title"
    data-ph-no-capture data-ph-no-record>
    <h2 id="family-consent-title">Vaccination consent</h2>
    {camps.loading&&<p role="status">Loading vaccination camps…</p>}
    {camps.error&&<p role="alert" className="error">{camps.error} <button className="text-button" onClick={camps.reload}>Retry</button></p>}
    {failure&&<p role="alert" className="error">{failure}</p>}
    {notice&&<p role="status">{notice}</p>}
    {camps.data&&!camps.data.records.length&&<p>No vaccination camps are open for {child}.</p>}
    {!camps.error&&!!camps.data?.records.length&&<ul className="arts-assets-list">{camps.data.records.map(camp=>
      <li className="medical-visit" key={camp.id}>
        <h3>{camp.title}</h3>
        <p>{dateLabel(camp.date,{day:'numeric',month:'short',year:'numeric'})} · {camp.startsAt}–{camp.endsAt} · {camp.venue}</p>
        <p>Your response for {child} <Badge tone={camp.decision==='approved'?'sage':'neutral'}>{consentLabels[camp.decision]}</Badge></p>
        {camp.recorded?<p>Vaccination recorded. Responses are closed.</p>:
          <div className="arts-asset-form-actions" role="group" aria-label={'Vaccination consent for '+child+' at '+camp.title}>
            <button type="button" className="button primary" disabled={!!saving||camps.loading||camp.decision==='approved'}
              onClick={()=>respond(camp,'approved')}>Approve vaccination</button>
            <button type="button" className="button" disabled={!!saving||camps.loading||camp.decision==='declined'}
              onClick={()=>respond(camp,'declined')}>Decline vaccination</button>
          </div>}
      </li>)}</ul>}
  </section>;
}
