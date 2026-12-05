'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {mailDirections,mailFollowUpFilters,mailLimits,
  type MailDirection,type MailFollowUpFilter,type MailRecord,type MailRegister} from '@/features/front-office/lib/front-office-mail';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest} from '@/shared/hooks/use-academic-resource';
import './front-office-mail-register.css';

const endpoint='/api/staff/mail-register';
const dateFormat={day:'numeric',month:'short',year:'numeric'} as const;
type Editor={campus:string;campusName:string;record?:MailRecord};
type Snapshot={body:string;attempt:number;data?:MailRegister;error?:string};

function followUpStatus(record:MailRecord,today:string) {
  if(record.completedAt)return {label:'Completed',tone:'sage'};
  return record.followUpDueOn && record.followUpDueOn<today
    ? {label:'Overdue',tone:'rose'} : {label:'Pending',tone:'sand'};
}

export function FrontOfficeMailRegister({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState('');
  const [campuses,setCampuses]=useState<MailRegister['campuses']>([]);
  const [direction,setDirection]=useState<MailDirection|'all'>('all');
  const [followUp,setFollowUp]=useState<MailFollowUpFilter>('all');
  const [draftQuery,setDraftQuery]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [attempt,setAttempt]=useState(0);
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [editor,setEditor]=useState<Editor>();
  const [draftDirection,setDraftDirection]=useState<MailDirection>('inward');
  const [mailDate,setMailDate]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const submission=useRef<{key:string;id:string}>(null);
  const body=JSON.stringify({workspaceId,campus:campus||null,action:'read',direction,followUp,query,page});
  const current=snapshot?.body===body?snapshot:undefined;
  const data=current?.data;
  const loading=current?.attempt!==attempt;
  const loadError=loading?undefined:current?.error;

  useEffect(()=>{
    const controller=new AbortController();
    academicRequest<MailRegister>(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])}).then(result=>{
      if(controller.signal.aborted)return;
      setCampuses(result.campuses);
      setSnapshot({body,attempt,data:result});
    }).catch(caught=>{
      if(controller.signal.aborted)return;
      setSnapshot({body,attempt,error:caught instanceof Error&&caught.name!=='TimeoutError'
        ?caught.message:'The register took too long to load. Try again.'});
    });
    return ()=>controller.abort();
  },[attempt,body]);

  function open(button:HTMLButtonElement,record?:MailRecord) {
    if(!data?.campusId)return;
    trigger.current=button;
    submission.current=null;
    setError('');setNotice('');
    setDraftDirection(record?.direction??(direction==='dispatch'?'dispatch':'inward'));
    setMailDate(record?.date??data.today);
    setEditor({campus:data.campusId,campusName:data.campuses.find(item=>item.id===data.campusId)?.name??'',record});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!editor||busy)return;
    const button=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    const action=editor.record?(button?.value==='complete'?'complete':'schedule'):'add';
    const fields=new FormData(event.currentTarget);
    const details={
      direction:draftDirection,
      date:mailDate,
      reference:String(fields.get('reference')??'').trim(),
      correspondent:String(fields.get('correspondent')??'').trim(),
      subject:String(fields.get('subject')??'').trim(),
      followUpDueOn:fields.get('followUpDueOn')||null,
      followUpNote:String(fields.get('followUpNote')??'').trim(),
    };
    if(action==='add'&&(!details.reference||!details.correspondent||!details.subject)){
      setError('Enter the reference, sender or recipient, and subject.');
      return;
    }
    if(action!=='complete'&&details.followUpNote&&!details.followUpDueOn){
      setError('Choose a due date for this follow-up note.');
      return;
    }
    const key=JSON.stringify(details);
    if(action==='add'&&submission.current?.key!==key) submission.current={key,id:crypto.randomUUID()};
    setBusy(true);setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({...details,workspaceId,campus:editor.campus,action,
          id:editor.record?.id??submission.current?.id,expected:editor.record?.revision??0})});
      if(action==='add'){
        if(direction!=='all')setDirection(draftDirection);
        setFollowUp('all');setQuery('');setDraftQuery('');
      }
      setPage(0);setAttempt(previous=>previous+1);setEditor(undefined);
      setNotice(action==='add'?'Correspondence logged.':action==='complete'?'Follow-up completed.':'Follow-up saved.');
      if(action!=='add')requestAnimationFrame(()=>heading.current?.focus());
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'The request timed out. Try again.');
    }finally{setBusy(false)}
  }

  return <section id="staff-mail-register" className="staff-card mail-register" aria-labelledby="mail-register-title"
    data-ph-no-capture data-ph-no-record>
    <header className="mail-register-row">
      <div>
        <h2 id="mail-register-title" ref={heading} tabIndex={-1}>Inward and dispatch register</h2>
        {data?.campusId&&<p>{data.pendingCount} pending {data.pendingCount===1?'follow-up':'follow-ups'} · {data.overdueCount} overdue</p>}
      </div>
      <button className="button primary" type="button" disabled={loading||!data?.campusId}
        onClick={event=>open(event.currentTarget)}>Log correspondence</button>
    </header>
    {!!campuses.length&&<>
      <form className="mail-register-search" onSubmit={event=>{
        event.preventDefault();setQuery(draftQuery.trim());setPage(0);setNotice('');
      }}>
        <Field label="Search by reference, name, or subject"><input name="search" type="search"
          maxLength={mailLimits.query} autoComplete="off" value={draftQuery} onChange={event=>setDraftQuery(event.target.value)}/></Field>
        <button className="button" type="submit">Search</button>
        {query&&<button type="button" className="text-button" onClick={()=>{setQuery('');setDraftQuery('');setPage(0)}}>Clear search</button>}
      </form>
      <div className="mail-register-filters">
        <Field label="Campus"><select value={campus||data?.campusId||campuses[0].id} onChange={event=>{
          setCampus(event.target.value);setPage(0);setNotice('');
        }}>
          {campuses.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}
        </select></Field>
        <Field label="Direction"><select value={direction} onChange={event=>{
          setDirection(event.target.value as MailDirection|'all');setPage(0);
        }}>
          <option value="all">All correspondence</option>
          {Object.entries(mailDirections).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="Follow-up status"><select value={followUp} onChange={event=>{
          setFollowUp(event.target.value as MailFollowUpFilter);setPage(0);
        }}>
          {Object.entries(mailFollowUpFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></Field>
      </div>
    </>}
    {notice&&<p role="status">{notice}</p>}
    {loading&&<AppLoading label="Loading correspondence…"/>}
    {loadError&&<p className="error" role="alert">{loadError} <button className="text-button" type="button" onClick={()=>{
      if(campus){setCampus('');setPage(0)}else setAttempt(previous=>previous+1);
    }}>Reload assigned campuses</button></p>}
    {data&&(!data.campusId?<p>Ask School Admin to assign you to a campus.</p>:<>
      {data.records.length?<ul className="mail-register-list">{data.records.map(record=>{
        const status=followUpStatus(record,data.today);
        return <li key={record.id}>
          <div className="mail-register-row">
            <div>
              <h3>{record.subject}</h3>
              <p>{record.direction==='inward'?'From':'To'} {record.correspondent}</p>
              <p>{mailDirections[record.direction]} · {record.reference} · <time dateTime={record.date}>{dateLabel(record.date,dateFormat)}</time></p>
            </div>
            {record.followUpDueOn&&<Badge tone={status.tone}>{status.label}</Badge>}
          </div>
          {record.followUpDueOn&&<p>Follow-up due <time dateTime={record.followUpDueOn}>{dateLabel(record.followUpDueOn,dateFormat)}</time></p>}
          {record.followUpNote&&<p className="mail-register-note">{record.followUpNote}</p>}
          <div className="mail-register-actions">
            <button type="button" className="button" disabled={loading}
              aria-label={(record.followUpDueOn?'Manage':'Set')+' follow-up for '+record.subject}
              onClick={event=>open(event.currentTarget,record)}>{record.followUpDueOn?'Manage follow-up':'Set follow-up'}</button>
          </div>
        </li>;
      })}</ul>:!loading&&<p>No correspondence matches these filters. Change the filters or use Log correspondence to add a letter or parcel.</p>}
      {(page>0||data.hasMore)&&<div className="mail-register-actions">
        <button className="button" type="button" disabled={!page||loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!data.hasMore||page===10000||loading} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>)}
    {editor&&<Modal title={editor.record?'Manage follow-up':'Log correspondence'} eyebrow="" className="mail-register-dialog"
      closeOnBackdrop={!busy} returnFocus={trigger} onClose={()=>{if(!busy){setEditor(undefined);if(error)setAttempt(previous=>previous+1)}}}>
      <form className="modal-body mail-register-form" onSubmit={save} data-ph-no-capture data-ph-no-record>
        {editor.record?<p><strong>{editor.record.subject}</strong> · {editor.record.reference}</p>:<>
          <p>{editor.campusName}</p>
          <Field label="Direction"><select value={draftDirection} disabled={busy}
            onChange={event=>setDraftDirection(event.target.value as MailDirection)}>
            {Object.entries(mailDirections).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Reference"><input name="reference" required maxLength={mailLimits.reference} disabled={busy}/></Field>
          <Field label={draftDirection==='inward'?'Sender':'Recipient'}>
            <input name="correspondent" required maxLength={mailLimits.correspondent} disabled={busy}/>
          </Field>
          <Field label="Subject"><input name="subject" required maxLength={mailLimits.subject} disabled={busy}/></Field>
          <Field label={draftDirection==='inward'?'Received date':'Sent date'}>
            <input type="date" value={mailDate} min="1900-01-01" max={data?.today} required disabled={busy}
              onChange={event=>setMailDate(event.target.value)}/>
          </Field>
        </>}
        <Field label={editor.record?'Follow-up due date':'Follow-up due date (optional)'}>
          <input type="date" name="followUpDueOn" min={mailDate||'1900-01-01'} max="2100-12-31"
            required={!!editor.record} defaultValue={editor.record?.followUpDueOn??''} disabled={busy}/>
        </Field>
        <Field label="Follow-up note (optional)"><textarea name="followUpNote" rows={2} maxLength={mailLimits.followUpNote}
          defaultValue={editor.record?.followUpNote??''} disabled={busy}/></Field>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={busy} onClick={()=>{setEditor(undefined);if(error)setAttempt(previous=>previous+1)}}>Cancel</button>
          {editor.record?.followUpDueOn&&!editor.record.completedAt&&<button className="button" type="submit" value="complete"
            formNoValidate disabled={busy}>Mark complete</button>}
          <button className="button primary" type="submit" value="save" disabled={busy}>
            {busy?'Saving…':editor.record?.completedAt?'Reopen follow-up':editor.record?'Save follow-up':'Log correspondence'}
          </button>
        </div>
      </form>
    </Modal>}
  </section>;
}
