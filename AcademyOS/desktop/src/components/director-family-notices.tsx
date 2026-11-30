'use client';

import {useRef,useState,type FormEvent} from 'react';
import {familyNoticeAudienceLabels,type FamilyNotice,type FamilyNoticeAdminView,type FamilyNoticeAudienceKind} from '@/lib/family-portals';
import {dateLabel} from '@/lib/teacher/model';
import {Field} from './ui';
import {DirectorNoticeReceipts} from './director-notice-receipts';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './family-portal.css';

const endpoint = '/api/staff/family-notices';

export function DirectorFamilyNotices({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<FamilyNoticeAdminView>(endpoint+'?'+new URLSearchParams({workspaceId}));
  const [id,setId] = useState('');
  const [withdrawId,setWithdrawId] = useState('');
  const [title,setTitle] = useState('');
  const [body,setBody] = useState('');
  const [audienceKind,setAudienceKind] = useState<FamilyNoticeAudienceKind|''>('');
  const [audienceKey,setAudienceKey] = useState('');
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [receiptNotice,setReceiptNotice] = useState<FamilyNotice|null>(null);
  const receiptTrigger = useRef<HTMLButtonElement>(null);

  const audiences = resource.data?.audiences ?? [];
  const targets = audiences.filter(audience=>audience.kind===audienceKind && audience.key!==null);
  const selectedAudience = audiences.find(audience=>audience.kind===audienceKind &&
    audience.key===(audienceKind==='school' ? null : audienceKey));

  async function write(action:'publish'|'withdraw',id:string) {
    if (busy || (action==='publish' && !selectedAudience)) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const forReview=action==='publish'&&selectedAudience?.kind==='school';
      const payload=forReview?{workspaceId,id,view:'director',action:'submit',title,body}:
        {workspaceId,id,action,...(action==='publish'&&selectedAudience
          ?{title,body,audienceKind:selectedAudience.kind,audienceKey:selectedAudience.key}:{})};
      await academicRequest(forReview?endpoint+'/approvals':endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        signal:AbortSignal.timeout(15_000),body:JSON.stringify(payload)});
      setId('');
      setWithdrawId('');
      setMessage(forReview?'Notice submitted for review.':action==='publish'?'Notice published.':'Notice withdrawn.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error && caught.name!=='TimeoutError' ? caught.message : 'The notice could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <section id="director-family-notices" className="staff-card family-admin" aria-labelledby="director-notices-heading">
    <div className="family-admin-actions">
      <h2 id="director-notices-heading">Published notices</h2>
      {resource.data && !id && !withdrawId && <button className="button primary" type="button" onClick={()=>{
        setId(crypto.randomUUID());setTitle('');setBody('');setAudienceKind('');setAudienceKey('');setError('');setMessage('');
      }}>New notice</button>}
    </div>
    {resource.loading && <p role="status">Loading notices…</p>}
    {resource.error && <p role="alert" className="error">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {message && <p role="status">{message}</p>}
    {id && <form className="family-admin-form" onSubmit={(event:FormEvent)=>{event.preventDefault();void write('publish',id)}}>
      <fieldset disabled={busy}>
        <div className="family-notice-audience">
          <Field label="Audience">
            <select required value={audienceKind} onChange={event=>{
              setAudienceKind(event.target.value as FamilyNoticeAudienceKind|'');
              setAudienceKey('');
            }}>
              <option value="" disabled>Choose an audience</option>
              {Object.entries(familyNoticeAudienceLabels).map(([kind,label])=>
                <option key={kind} value={kind} disabled={!audiences.some(audience=>audience.kind===kind)}>{label}</option>)}
            </select>
          </Field>
          {audienceKind && audienceKind!=='school' && <Field label={familyNoticeAudienceLabels[audienceKind]}>
            <select required value={audienceKey} onChange={event=>setAudienceKey(event.target.value)}>
              <option value="" disabled>Choose {audienceKind==='group'?'a custom group':'a '+audienceKind}</option>
              {targets.map(audience=><option key={audience.key} value={audience.key!}>{audience.label}</option>)}
            </select>
          </Field>}
        </div>
        {selectedAudience && <p className="family-notice-recipients muted">{
          selectedAudience.kind==='school'?'All linked parents and students will see this notice after approval.':
            <>Students in <strong>{selectedAudience.label}</strong> and their linked guardians can see this notice.</>
        }</p>}
        <Field label="Notice title"><input required minLength={3} maxLength={120} value={title} onChange={event=>setTitle(event.target.value)}/></Field>
        <Field label="Notice message"><textarea required rows={4} maxLength={2000} value={body} onChange={event=>setBody(event.target.value)}/></Field>
      </fieldset>
      <div className="family-admin-actions">
        <button className="button" type="button" disabled={busy} onClick={()=>{setId('');setError('')}}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy || !selectedAudience}>{busy?'Saving…':selectedAudience?.kind==='school'?'Submit for review':'Publish notice'}</button>
      </div>
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
    {resource.data && (resource.data.notices.length ? <ul className="family-list">{resource.data.notices.map(notice=><li className="family-notice-row" key={notice.id}>
      <div><h3>{notice.title}</h3><small><time dateTime={notice.date}>{dateLabel(notice.date)}</time> · {notice.audienceLabel}</small>
        <p className="family-long">{notice.body}</p></div>
      {withdrawId===notice.id ? <div className="family-admin-actions">
        <button className="button" type="button" disabled={busy} onClick={()=>{setWithdrawId('');setError('')}}>Keep notice</button>
        <button className="button primary" type="button" disabled={busy} onClick={()=>void write('withdraw',notice.id)}>Confirm withdrawal</button>
      </div> : <div className="family-admin-actions">
        <button className="button" type="button" aria-haspopup="dialog" aria-label={'View receipts for '+notice.title}
          disabled={busy} onClick={event=>{
          receiptTrigger.current=event.currentTarget;
          setReceiptNotice(notice);
        }}>View receipts</button>
        <button className="button" type="button" disabled={busy || !!id || !!withdrawId} onClick={()=>{setWithdrawId(notice.id);setError('')}}>Withdraw</button>
      </div>}
    </li>)}</ul> : <p>No family notices published yet.</p>)}
    {receiptNotice&&<DirectorNoticeReceipts workspaceId={workspaceId} notice={receiptNotice}
      returnFocus={receiptTrigger} onClose={()=>setReceiptNotice(null)}/>}
  </section>;
}
