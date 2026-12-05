'use client';

import {useId,useRef,useState,type FormEvent} from 'react';
import {familyNoticeAudienceLabels,familyNoticeSearchLimit,type FamilyNotice,type FamilyNoticeArchiveStatus,
  type FamilyNoticeDirectorArchive,type FamilyNoticeAudienceKind} from '@/features/family-portal/lib/family-portals';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field} from '@/shared/ui/primitives';
import {NoticeArchivePagination} from '@/features/communications/components/notice-archive-pagination';
import {DirectorNoticeReceipts} from './director-notice-receipts';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/family-portal/components/family-portal.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/staff/family-notices';
const archiveDateFormat = {day:'numeric',month:'short',year:'numeric'} as const;

export function DirectorFamilyNotices({workspaceId}:{workspaceId:string}) {
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState('');
  const statusId = useId();
  const [status,setStatus] = useState<FamilyNoticeArchiveStatus>('all');
  const [page,setPage] = useState(0);
  const resource = useAcademicResource<FamilyNoticeDirectorArchive>(
    endpoint+'?'+new URLSearchParams({workspaceId,archive:'1',q:query,status,page:String(page)}),true,
  );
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

  function changePage(value:number) {
    setPage(value);
    setWithdrawId('');
  }

  function searchArchive(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(search.trim());
    changePage(0);
  }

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
      if (action==='withdraw' && status==='published' && page>0 && resource.data?.notices.length===1) setPage(page-1);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error && caught.name!=='TimeoutError' ? caught.message : 'The notice could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <section id="director-family-notices" className="staff-card family-admin" aria-labelledby="director-notices-heading">
    <div className="family-admin-actions family-notices-heading">
      <h2 id="director-notices-heading">Announcement and circular archive</h2>
      {resource.data && !id && !withdrawId && <button className="button primary" type="button" onClick={()=>{
        setId(crypto.randomUUID());setTitle('');setBody('');setAudienceKind('');setAudienceKey('');setError('');setMessage('');
      }}>New notice</button>}
    </div>
    {resource.loading && <AppLoading label="Loading notices…"/>}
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
          selectedAudience.kind==='department'?<>Active staff assigned to <strong>{selectedAudience.label}</strong> will receive this notice.</>:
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
    <form className="family-notice-search" role="search" aria-label="Search announcement archive" onSubmit={searchArchive}>
      <label>Find a notice
        <input name="noticeSearch" type="search" value={search} maxLength={familyNoticeSearchLimit}
          placeholder="Title or message" disabled={busy} onChange={event=>setSearch(event.target.value)}/>
      </label>
      <div className="family-notice-status-filter">
        <label htmlFor={statusId}>Status</label>
        <select id={statusId} value={status} disabled={busy} onChange={event=>{
          setStatus(event.target.value as FamilyNoticeArchiveStatus);changePage(0);
        }}>
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="withdrawn">Withdrawn</option>
        </select>
      </div>
      <button className="button" type="submit" disabled={busy}>Search</button>
      {query&&<button className="button" type="button" disabled={busy} onClick={()=>{
        setSearch('');setQuery('');changePage(0);
      }}>Clear search</button>}
    </form>
    {resource.data && (resource.data.notices.length ? <ul className="family-list">{resource.data.notices.map(notice=><li className="family-notice-row family-notice-archive-row" key={notice.id}>
      <div>
        <div className="family-notice-row-heading">
          <h3>{notice.title}</h3>
          <Badge tone="neutral">{notice.withdrawnDate?'Withdrawn':'Published'}</Badge>
        </div>
        <small>Published <time dateTime={notice.date}>{dateLabel(notice.date,archiveDateFormat)}</time> · {notice.audienceLabel}</small>
        {notice.withdrawnDate&&<small>Withdrawn <time dateTime={notice.withdrawnDate}>{dateLabel(notice.withdrawnDate,archiveDateFormat)}</time></small>}
        <p className="family-long">{notice.body}</p>
      </div>
      <div className="family-notice-archive-summary">
        <dl className="family-stats">
          <div><dt>Read</dt><dd>{notice.readCount}</dd></div>
          <div><dt>Acknowledged</dt><dd>{notice.acknowledgedCount}</dd></div>
        </dl>
        {withdrawId===notice.id ? <div className="family-admin-actions">
          <button className="button" type="button" disabled={busy} onClick={()=>{setWithdrawId('');setError('')}}>Keep notice</button>
          <button className="button primary" type="button" disabled={busy} onClick={()=>void write('withdraw',notice.id)}>Confirm withdrawal</button>
        </div> : <div className="family-admin-actions">
          <button className="button" type="button" aria-haspopup="dialog" aria-label={'View receipts for '+notice.title}
            disabled={busy} onClick={event=>{
            receiptTrigger.current=event.currentTarget;
            setReceiptNotice(notice);
          }}>View receipts</button>
          {!notice.withdrawnDate&&<button className="button" type="button" disabled={busy || !!id || !!withdrawId}
            onClick={()=>{setWithdrawId(notice.id);setError('')}}>Withdraw</button>}
        </div>}
      </div>
    </li>)}</ul> : <p>{query||status!=='all'||page>0?'No notices match these filters.':'No announcements or circulars published yet.'}</p>)}
    <NoticeArchivePagination page={page} hasMore={resource.data?.hasMore} loading={resource.loading||busy} onPageChange={changePage}/>
    {receiptNotice&&<DirectorNoticeReceipts workspaceId={workspaceId} notice={receiptNotice}
      returnFocus={receiptTrigger} onClose={()=>{setReceiptNotice(null);resource.reload()}}/>}
  </section>;
}
