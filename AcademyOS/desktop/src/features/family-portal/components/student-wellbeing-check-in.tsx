'use client';

import {useState,type FormEvent} from 'react';
import {studentCheckInEndpoint as endpoint,wellbeingRatings,type WellbeingReceipt} from '@/features/counselling/lib/wellbeing';
import {CounsellingError,counsellingDateLabel,saveCounselling} from '@/features/counselling/components/counselling-controls';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/counselling/styles/wellbeing-check-in.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const moodLabels = ['Very low','Low','Okay','Good','Very good'];
const schoolworkLabels = ['Very difficult','Difficult','Manageable','Easy','Very easy'];

export function StudentWellbeingCheckIn({link}:{link:string}) {
  const receipt = useAcademicResource<WellbeingReceipt>(endpoint+'?'+new URLSearchParams({link}));
  const [submittedWeek,setSubmittedWeek] = useState('');
  const data = receipt.data;
  return <section className="family-panel wellbeing-panel" id="family-wellbeing" aria-labelledby="wellbeing-check-in-title"
    data-ph-no-capture data-ph-no-record>
    <div className="wellbeing-heading">
      <h2 id="wellbeing-check-in-title">Weekly wellbeing check-in</h2>
      {data&&<p>Week of {counsellingDateLabel(data.weekOf)}</p>}
    </div>
    <CounsellingError error={receipt.error} retry={receipt.reload}/>
    {receipt.loading&&<AppLoading label="Checking this week’s check-in…"/>}
    {data&&(data.submitted||submittedWeek===data.weekOf
      ? <p role="status">Thanks. Your check-in for this week is recorded.</p>
      : <CheckInForm key={data.weekOf} weekOf={data.weekOf} link={link}
          onSaved={result=>setSubmittedWeek(result.weekOf)} refresh={receipt.reload}/>)}
  </section>;
}

function CheckInForm({weekOf,link,onSaved,refresh}:{weekOf:string;link:string;onSaved:(receipt:WellbeingReceipt)=>void;refresh:()=>void}) {
  const request=useAcademicRequest();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onSaved(await saveCounselling<WellbeingReceipt>(endpoint,{
        link,weekOf,mood:Number(form.get('mood')),schoolwork:Number(form.get('schoolwork')),
      },request));
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'Your check-in could not be sent.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="wellbeing-form" onSubmit={submit} autoComplete="off">
    <p>Your answers are private. Counsellors see group trends. If you want individual support, contact your school counsellor directly.</p>
    <div className="wellbeing-questions">
      <Ratings name="mood" prompt="How have you been feeling this week?" labels={moodLabels} disabled={busy}/>
      <Ratings name="schoolwork" prompt="How manageable has schoolwork felt this week?" labels={schoolworkLabels} disabled={busy}/>
    </div>
    <CounsellingError error={error}/>
    <div className="counselling-actions">
      <button className="button primary" type="submit" disabled={busy}>{busy?'Sending…':'Submit check-in'}</button>
      {error&&<button className="button" type="button" onClick={refresh}>Refresh form</button>}
    </div>
  </form>;
}

function Ratings({name,prompt,labels,disabled}:{name:string;prompt:string;labels:string[];disabled:boolean}) {
  return <fieldset className="wellbeing-choices" disabled={disabled}>
    <legend>{prompt}</legend>
    {wellbeingRatings.map((rating,index)=><label key={rating}>
      <input type="radio" name={name} value={rating} required/>
      <span>{labels[index]}</span>
    </label>)}
  </fieldset>;
}
