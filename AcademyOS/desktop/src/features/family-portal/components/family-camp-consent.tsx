'use client';

import {useEffect,useRef,useState} from 'react';
import {consentLabels,type ConsentDecision,type GuardianConsentCamp} from '@/features/medical/lib/medical-camps';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/family/medical-room/camp-consent';

export function FamilyConsentReminders({link,child,onReview}:{link:string;child:string;onReview:(camp:string)=>void}) {
  const {data,error,reload}=useAcademicResource<{records:GuardianConsentCamp[]}>(endpoint+'?'+new URLSearchParams({link}),true);
  useEffect(()=>{
    function refresh(){if(document.visibilityState==='visible')reload()}
    function responseChanged(event:Event){if((event as CustomEvent<string>).detail===link)reload()}
    const timer=window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('family-camp-consent-changed',responseChanged);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('family-camp-consent-changed',responseChanged);
    };
  },[link,reload]);
  const pending=data?.records.filter(camp=>camp.decision==='pending'&&!camp.recorded);
  if(error||!pending?.length)return null;
  return <section className="family-panel medical-room" aria-label={'Consent reminders for '+child} data-ph-no-capture data-ph-no-record>
    <h2>Vaccination consent for {child}</h2>
    <ul className="arts-assets-list">{pending.map(camp=><li className="medical-visit" key={camp.id}>
      <div className="arts-assets-heading"><div><h3>{camp.title}</h3>
        <p>{camp.revision>1?'Camp rescheduled':'Camp scheduled'} · {dateLabel(camp.date)} · {camp.startsAt}</p></div>
        <button type="button" className="button primary" onClick={()=>onReview(camp.id)}
          aria-label={'Review consent for '+child+' at '+camp.title}>Review consent</button>
      </div>
    </li>)}</ul>
  </section>;
}

export function FamilyCampConsent({link,child,target}:{link:string;child:string;target?:string}) {
  const camps=useAcademicResource<{records:GuardianConsentCamp[]}>(endpoint+'?'+new URLSearchParams({link}),true);
  const [saving,setSaving]=useState('');
  const [notice,setNotice]=useState('');
  const [failure,setFailure]=useState('');

  const section=useRef<HTMLElement>(null);
  const focused=useRef(false);
  useEffect(()=>{
    if(!target||focused.current||(!camps.data&&!camps.error))return;
    focused.current=true;
    const heading=document.getElementById('consent-camp-'+target)??section.current;
    heading?.focus();
    heading?.scrollIntoView({block:'center'});
  },[target,camps.data,camps.error]);

  async function respond(camp:GuardianConsentCamp,decision:ConsentDecision) {
    if(saving||camps.loading)return;
    setSaving(camp.id);setFailure('');setNotice('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        link,camp:camp.id,campRevision:camp.revision,responseRevision:camp.responseRevision,decision,
      })});
      window.dispatchEvent(new CustomEvent('family-camp-consent-changed',{detail:link}));
      setNotice('You '+decision+' vaccination for '+child+' at '+camp.title+'.');
    } catch(error) {
      setFailure(error instanceof Error?error.message:'Your response could not be saved.');
    } finally {setSaving('');camps.reload()}
  }

  return <section ref={section} tabIndex={-1} className="family-panel medical-room" id="family-camp-consent" aria-labelledby="family-consent-title"
    data-ph-no-capture data-ph-no-record>
    <h2 id="family-consent-title">Vaccination consent</h2>
    {camps.loading&&<AppLoading label="Loading vaccination camps…"/>}
    {camps.error&&<p role="alert" className="error">{camps.error} <button className="text-button" onClick={camps.reload}>Retry</button></p>}
    {failure&&<p role="alert" className="error">{failure}</p>}
    {notice&&<p role="status">{notice}</p>}
    {target&&camps.data&&camps.data.records.length>0&&!camps.data.records.some(c=>c.id===target)&&<p role="status">This camp is no longer open for consent.</p>}
    {camps.data&&!camps.data.records.length&&<p>No vaccination camps are open for {child}.</p>}
    {!camps.error&&!!camps.data?.records.length&&<ul className="arts-assets-list">{camps.data.records.map(camp=>
      <li className="medical-visit" key={camp.id}>
        <h3 tabIndex={-1} id={'consent-camp-'+camp.id}>{camp.title}</h3>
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
