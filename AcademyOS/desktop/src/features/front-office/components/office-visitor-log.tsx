'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {
  gatePassNumber,visitorHostLimit,visitorNameLimit,visitorReasonLimit,visitTimestamp,
  type VisitorChange,type VisitorLog,type VisitorView,type VisitorVisit,
} from '@/features/front-office/lib/office-visitors';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource,useSampleAcademicData} from '@/shared/hooks/use-academic-resource';
import './office-visitor-log.css';
import {AppEmpty,AppError,AppLoading} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/visitors';
type Editor={campus:string;campusName:string;visit?:VisitorVisit};
type Result={text:string;passId?:string};

export function OfficeVisitorLog({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const sample=useSampleAcademicData();
  const [campus,setCampus]=useState('');
  const [campuses,setCampuses]=useState<VisitorLog['campuses']>([]);
  const [view,setView]=useState<VisitorView>('active');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<Result>();
  const trigger=useRef<HTMLButtonElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const submission=useRef<{key:string;id:string}>(null);
  const params=new URLSearchParams({workspaceId,view,page:String(page)});
  if(campus)params.set('campus',campus);
  const resource=useAcademicResource<VisitorLog>(endpoint+'?'+params,true);
  const data=resource.data;
  useEffect(()=>{if(data)setCampuses(data.campuses)},[data]);
  const visibleCampuses=data?.campuses??campuses;
  const currentCampus=data?.campusId??(campus||visibleCampuses[0]?.id||'');

  function open(button:HTMLButtonElement,visit?:VisitorVisit) {
    if(!data?.campusId)return;
    trigger.current=button;
    submission.current=null;
    setError('');
    setEditor({visit,campus:data.campusId,campusName:data.campuses.find(item=>item.id===data.campusId)?.name??''});
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!editor||busy)return;
    const isCheckout=Boolean(editor.visit);
    const form=new FormData(event.currentTarget);
    const name=String(form.get('name')??'').trim();
    const host=String(form.get('host')??'').trim();
    const reason=String(form.get('reason')??'').trim();
    if(!isCheckout&&(!name||!host||!reason)) {
      setError('Enter the visitor’s name, their host, and a reason for the visit.');
      return;
    }
    const key=JSON.stringify({name,host,reason});
    if(!isCheckout&&submission.current?.key!==key)submission.current={key,id:crypto.randomUUID()};
    setBusy(true);setError('');setResult(undefined);
    try{
      const saved=await request<VisitorChange>(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        signal:AbortSignal.timeout(12000),body:JSON.stringify({
          workspaceId,campus:editor.campus,id:editor.visit?.id??submission.current?.id,
          action:isCheckout?'check_out':'check_in',name,host,reason,
        })});
      const serial=gatePassNumber(saved.passNumber);
      setResult(saved.checkedOutAt?{text:serial+' checked out.'}:{text:serial+' issued.',passId:saved.id});
      setView('active');
      setPage(0);
      setEditor(undefined);
      resource.reload();
      if(isCheckout)requestAnimationFrame(()=>heading.current?.focus());
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'The request timed out. Try again.');
    }finally{setBusy(false)}
  }

  function passUrl(id:string) {
    return endpoint+'?'+new URLSearchParams({workspaceId,pass:id});
  }

  return <section id="staff-visitors" className="staff-card visitor-log" aria-labelledby="visitor-log-title" data-ph-no-capture data-ph-no-record>
    <header className="visitor-row">
      <div><h2 id="visitor-log-title" ref={heading} tabIndex={-1}>Visitor log</h2>
        <p className="visitor-log-intro">Check visitors in with a gate pass and check them out when they leave.</p></div>
      <button className="button primary" type="button" disabled={!data?.campusId||resource.loading}
        onClick={event=>open(event.currentTarget)}>Check in visitor</button>
    </header>
    {!!visibleCampuses.length&&<div className="app-toolbar visitor-controls">
      <Field label="Campus"><select value={currentCampus} onChange={event=>{
        setCampus(event.target.value);setPage(0);setResult(undefined);
      }}>
        {!currentCampus&&<option value="" disabled>Select campus</option>}
        {visibleCampuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      <div className="visitor-view-bar">
        <div className="dept-segmented" role="group" aria-label="Visitor log view">
          <button className="button" type="button" aria-pressed={view==='active'}
            onClick={()=>{setView('active');setPage(0)}}>On campus{data?' ('+data.activeCount+')':''}</button>
          <button className="button" type="button" aria-pressed={view==='history'}
            onClick={()=>{setView('history');setPage(0)}}>Visit history</button>
        </div>
        <button className="text-button" type="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>
      </div>
    </div>}
    {result&&<div className="visitor-result">
      <p role="status">{result.text}</p>
      {!sample&&result.passId&&<a className="button" href={passUrl(result.passId)} target="_blank" rel="noreferrer">Open gate pass</a>}
    </div>}
    {resource.loading&&<AppLoading label="Loading visitor log…"/>}
    {resource.error&&<AppError message={resource.error}
      onRetry={()=>{if(campus){setCampus('');setPage(0)}else resource.reload()}}/>}
    {data&&(!data.campusId?<p>Ask School Admin to assign you to a campus.</p>:<>
      {!!data.visits.length?<ul className="visitor-list">
        {data.visits.map(visit=><li key={visit.id}>
          <div className="visitor-row">
            <div><h3>{visit.name}</h3><p>Visiting {visit.host}</p></div>
            <Badge tone={visit.checkedOutAt?'neutral':'lilac'}>Pass {gatePassNumber(visit.passNumber)}</Badge>
          </div>
          <p className="visitor-reason">{visit.reason}</p>
          <dl className="visitor-times">
            <div><dt>Checked in</dt><dd><time dateTime={visit.checkedInAt}>{visitTimestamp(visit.checkedInAt,data.timezone)}</time></dd></div>
            {visit.checkedOutAt&&<div><dt>Checked out</dt><dd><time dateTime={visit.checkedOutAt}>
              {visitTimestamp(visit.checkedOutAt,data.timezone)}</time></dd></div>}
          </dl>
          {!visit.checkedOutAt&&<div className="visitor-actions">
            {!sample&&<a className="button" href={passUrl(visit.id)} target="_blank" rel="noreferrer"
              aria-label={'Open gate pass '+gatePassNumber(visit.passNumber)}>Gate pass</a>}
            <button className="button" type="button" disabled={resource.loading} aria-label={'Check out '+visit.name}
              onClick={event=>open(event.currentTarget,visit)}>Check out</button>
          </div>}
        </li>)}
      </ul>:!resource.loading&&<AppEmpty compact title={view==='active'?'Nobody signed in':'No past visits'}>{view==='active'?'No visitors currently on campus.':'No checked-out visits at this campus.'}</AppEmpty>}
      {(page>0||data.hasMore)&&<div className="visitor-actions visitor-paging">
        <button className="button" type="button" disabled={!page||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={!data.hasMore||page===10000||resource.loading}
          onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>)}
    {editor&&<Modal title={editor.visit?'Check out visitor':'Check in visitor'} eyebrow="" className="visitor-dialog"
      closeOnBackdrop={!busy} returnFocus={trigger} onClose={()=>{if(!busy)setEditor(undefined)}}>
      <form className="modal-body visitor-form" onSubmit={save} data-ph-no-capture data-ph-no-record>
        {editor.visit?<p>Record check-out for <strong>{editor.visit.name}</strong> with pass {gatePassNumber(editor.visit.passNumber)}?</p>:<>
          <p>{editor.campusName}</p>
          <Field label="Visitor name"><input name="name" required maxLength={visitorNameLimit} disabled={busy}/></Field>
          <Field label="Host"><input name="host" required maxLength={visitorHostLimit} disabled={busy}/></Field>
          <Field label="Reason for visit"><textarea name="reason" rows={3} required maxLength={visitorReasonLimit} disabled={busy}/></Field>
        </>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="form-actions">
          <button className="button" type="button" disabled={busy} onClick={()=>setEditor(undefined)}>Cancel</button>
          <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':editor.visit?'Check out':'Check in and issue pass'}</button>
        </div>
      </form>
    </Modal>}
  </section>;
}
