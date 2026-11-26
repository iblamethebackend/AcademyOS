'use client';

import {useState,type FormEvent} from 'react';
import type {FamilyNotice} from '@/lib/family-portals';
import {dateLabel} from '@/lib/teacher/model';
import {Field} from './ui';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './family-portal.css';

const endpoint = '/api/staff/family-notices';

export function DirectorFamilyNotices({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{notices:FamilyNotice[]}>(endpoint+'?'+new URLSearchParams({workspaceId}));
  const [id,setId] = useState('');
  const [withdrawId,setWithdrawId] = useState('');
  const [title,setTitle] = useState('');
  const [body,setBody] = useState('');
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);

  async function write(action:'publish'|'withdraw',id:string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,id,action,title,body})});
      setId('');
      setWithdrawId('');
      setMessage(action==='publish'?'Notice published.':'Notice withdrawn.');
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The notice could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <section id="director-family-notices" className="staff-card family-admin" aria-labelledby="director-notices-heading">
    <div className="family-admin-actions">
      <h2 id="director-notices-heading">Published notices</h2>
      {resource.data && !id && !withdrawId && <button className="button primary" type="button" onClick={()=>{
        setId(crypto.randomUUID());setTitle('');setBody('');setError('');setMessage('');
      }}>New notice</button>}
    </div>
    {resource.loading && <p role="status">Loading notices…</p>}
    {resource.error && <p role="alert" className="error">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {message && <p role="status">{message}</p>}
    {id && <form className="family-admin-form" onSubmit={(event:FormEvent)=>{event.preventDefault();void write('publish',id)}}>
      <fieldset disabled={busy}>
        <p>Visible to linked children and guardians across this school.</p>
        <Field label="Notice title"><input required minLength={3} maxLength={120} value={title} onChange={event=>setTitle(event.target.value)}/></Field>
        <Field label="Notice message"><textarea required rows={4} maxLength={2000} value={body} onChange={event=>setBody(event.target.value)}/></Field>
      </fieldset>
      <div className="family-admin-actions">
        <button className="button" type="button" disabled={busy} onClick={()=>{setId('');setError('')}}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Publishing…':'Publish notice'}</button>
      </div>
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
    {resource.data && (resource.data.notices.length ? <ul className="family-list">{resource.data.notices.map(notice=><li className="family-notice-row" key={notice.id}>
      <div><h3>{notice.title}</h3><small>{dateLabel(notice.date)}</small><p className="family-long">{notice.body}</p></div>
      {withdrawId===notice.id ? <div className="family-admin-actions">
        <button className="button" type="button" disabled={busy} onClick={()=>{setWithdrawId('');setError('')}}>Keep notice</button>
        <button className="button primary" type="button" disabled={busy} onClick={()=>void write('withdraw',notice.id)}>Confirm withdrawal</button>
      </div> : <button className="button" type="button" disabled={busy || !!id || !!withdrawId} onClick={()=>{setWithdrawId(notice.id);setError('')}}>Withdraw</button>}
    </li>)}</ul> : <p>No family notices published yet.</p>)}
  </section>;
}
