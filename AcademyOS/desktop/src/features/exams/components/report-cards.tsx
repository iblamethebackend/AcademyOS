'use client';

import {useState,type FormEvent} from 'react';
import {
  reportStatuses,reportWindowLimit,type FamilyReports,type ReportAction,type ReportPreview,type ReportQueue,
  type ReportRun,type ReportView,type ReportWindows,type StudentReport,
} from '@/features/exams/lib/report-cards';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './report-cards.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const endpoint = '/api/staff/report-cards';
const titles = {draft:'Prepare report cards',discard:'Discard draft'};
const confirmations = {draft:'Report draft prepared.',discard:'Report draft discarded.'};
type EditAction = Extract<ReportAction,'draft'|'discard'>;
type Editor = {id:string;action:EditAction;run?:ReportRun};

export function ReportOverview({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<{pending:number;published:number}>(endpoint+'?'+new URLSearchParams({workspaceId,view:'director'}));
  return <section className="staff-card report-panel" id="director-report-cards" aria-labelledby="director-report-cards-title">
    <h2 id="director-report-cards-title">Review and publishing status</h2>
    {resource.loading && <AppLoading label="Loading report counts…"/>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.data && (resource.data.pending||resource.data.published
      ? <p>{resource.data.pending} awaiting approval · {resource.data.published} published class reports</p>
      : <p>No class reports are awaiting approval or published. Reports appear here after Examinations submits them.</p>)}
  </section>;
}

export function StaffReportCards({workspaceId,view}:{workspaceId:string;view:Exclude<ReportView,'director'>}) {
  const [page,setPage] = useState(0);
  const [preview,setPreview] = useState('');
  const [editor,setEditor] = useState<Editor>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const query = endpoint+'?'+new URLSearchParams({workspaceId,view});
  const resource = useAcademicResource<ReportQueue>(query+'&page='+page,true);
  const queue = resource.data;
  const previewQuery = preview ? query+'&report='+encodeURIComponent(preview) : undefined;
  function open(action:EditAction,run?:ReportRun) {
    setError('');
    setEditor({action,id:run?.id ?? crypto.randomUUID(),run});
  }
  async function save(event:FormEvent<HTMLFormElement>,windowIds:string[]) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...Object.fromEntries(new FormData(event.currentTarget)),workspaceId,view,windowIds,
        id:editor.id,revision:editor.run?.revision ?? 0,action:editor.action,
      })});
      setMessage(confirmations[editor.action]);
      if (editor.action==='draft') setPage(0);
      setEditor(undefined);
      resource.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The report could not be saved.');
    } finally {setBusy(false)}
  }
  return <section className="staff-card report-panel" id="staff-report-cards" aria-labelledby="staff-report-cards-title">
    <div className="report-heading">
      <div><h2 id="staff-report-cards-title">{view==='exams'?'Report cards':'Campus report cards'}</h2>
        <p className="report-intro">{view==='exams'?'Prepare report cards by class and send them to the principal to publish.':'Review report cards from Examinations and publish them to families.'}</p></div>
      {view==='exams' && queue && <button className="button primary" type="button" disabled={!queue.classes?.length}
        onClick={()=>open('draft')}>Prepare report cards</button>}
    </div>
    {message && <p role="status">{message}</p>}
    {resource.loading && !queue && <AppLoading label="Loading report cards…"/>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {queue && <>
      {queue.reports.length ? <ul className="report-list">{queue.reports.map(run=><li key={run.id}>
        <div className="report-heading">
          <div><h3>{run.title}</h3><p>{run.class_name} · {run.campus_name} · {run.academic_year}</p>
            <small>{run.student_count} {run.student_count===1?'student':'students'}{run.published_on?' · Published '+dateLabel(run.published_on):''}</small></div>
          <Badge tone="neutral">{reportStatuses[run.status]}</Badge>
        </div>
        {(run.return_reason ?? run.withdrawal_reason) && <p>{run.return_reason ?? run.withdrawal_reason}</p>}
        <div className="report-actions">
          <button className="button" type="button" aria-expanded={preview===run.id}
            onClick={()=>setPreview(preview===run.id?'':run.id)}>{preview===run.id?'Close preview':'Preview report cards'}</button>
          {view==='exams' && run.status==='draft' && <button className="text-button" type="button" onClick={()=>open('discard',run)}>Discard draft</button>}
        </div>
        {preview===run.id && previewQuery && <StaffPreview key={run.id} url={previewQuery}/>}
      </li>)}</ul> : <p>{queue.campusMissing?'Ask School Admin to assign you to a campus.'
        : view==='exams'&&!queue.classes?.length?'Assign students and a campus to a class before preparing report cards.'
        :view==='exams'?'No report cards prepared yet. Prepare a draft for a class to send it to the principal.'
        :'No report cards are waiting for you. Drafts from Examinations appear here for approval.'}</p>}
      <ReportPaging page={page} hasMore={queue.hasMore} busy={resource.loading} change={value=>{setPreview('');setPage(value)}}/>
    </>}
    {editor && queue && <ReportEditor key={editor.id} editor={editor} queue={queue} query={query} busy={busy} error={error}
      save={save} close={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function ReportEditor({editor,queue,query,busy,error,save,close}:{
  editor:Editor;queue:ReportQueue;query:string;busy:boolean;error:string;
  save:(event:FormEvent<HTMLFormElement>,windowIds:string[])=>void;close:()=>void;
}) {
  const [classId,setClassId] = useState('');
  const [page,setPage] = useState(0);
  const [windows,setWindows] = useState<string[]>([]);
  const {action,run} = editor;
  const drafting = action==='draft';
  const marked = useAcademicResource<ReportWindows>(drafting&&classId
    ? query+'&'+new URLSearchParams({classId,page:String(page)}) : undefined);
  return <Modal title={titles[action]} eyebrow="" onClose={close} closeOnBackdrop={!busy}>
    <form className="modal-body report-form" onSubmit={event=>save(event,windows)}>
      <fieldset disabled={busy}>
        {run && <p><strong>{run.title}</strong> · {run.class_name} · {run.academic_year}</p>}
        {drafting && <>
          <Field label="Report title"><input name="title" minLength={3} maxLength={80} required placeholder="e.g. Term 1"/></Field>
          <Field label="Class"><select name="classId" required value={classId} onChange={event=>{
            setClassId(event.target.value);setPage(0);setWindows([]);
          }}><option value="" disabled>Choose a class</option>{queue.classes?.map(cls=><option key={cls.id} value={cls.id}>{cls.name}</option>)}</select></Field>
          {classId && <fieldset className="report-window-options">
            <legend>Submitted marks windows</legend>
            <p>{windows.length} of {reportWindowLimit} selected · {queue.academicYear}</p>
            {marked.loading && <AppLoading label="Loading submitted marks…"/>}
            {marked.error && <p className="error" role="alert">{marked.error} <button className="text-button" onClick={marked.reload} type="button">Retry</button></p>}
            {marked.data && (marked.data.windows.length ? marked.data.windows.map(window=>{
              const checked = windows.includes(window.id);
              return <label className="report-option" key={window.id}>
                <input type="checkbox" checked={checked} disabled={!checked&&windows.length===reportWindowLimit}
                  onChange={()=>setWindows(current=>checked?current.filter(id=>id!==window.id):[...current,window.id])}/>
                <span><strong>{window.title}</strong><small>{window.subject} · {window.maxScore} max marks</small></span>
              </label>;
            }) : <p>No submitted marks windows on this page.</p>)}
            <ReportPaging page={page} hasMore={marked.data?.hasMore ?? false} busy={marked.loading} change={setPage}/>
          </fieldset>}
        </>}
        {action==='discard' && <p>The draft will be closed and kept in the report history.</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="button" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy||drafting&&(!classId||!windows.length)}>{busy?'Saving…':titles[action]}</button>
      </div>
    </form>
  </Modal>;
}

export function StaffPreview({url}:{url:string}) {
  const [selected,setSelected] = useState('');
  const roster = useAcademicResource<ReportPreview>(url);
  const student = selected || roster.data?.students?.[0]?.studentId;
  const result = useAcademicResource<ReportPreview>(student?url+'&student='+encodeURIComponent(student):undefined);
  return <div className="report-preview">
    {roster.loading && <AppLoading label="Loading students…"/>}
    {roster.error && <p className="error" role="alert">{roster.error} <button className="text-button" onClick={roster.reload}>Retry</button></p>}
    {roster.data?.students && <Field label="Student preview"><select value={student ?? ''} onChange={event=>setSelected(event.target.value)}>
      {roster.data.students.map(person=><option key={person.studentId} value={person.studentId}>{person.studentName} · {person.admissionNumber}</option>)}
    </select></Field>}
    {result.loading && <AppLoading label="Loading results…"/>}
    {result.error && <p className="error" role="alert">{result.error} <button className="text-button" onClick={result.reload}>Retry</button></p>}
    {result.data?.card && <ReportResults card={result.data.card}/>}
  </div>;
}

export function FamilyReportCards({link}:{link:string}) {
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState('');
  const query = '/api/family/report-cards?'+new URLSearchParams({link});
  const resource = useAcademicResource<FamilyReports>(query+'&page='+page);
  const detailQuery = selected ? query+'&report='+encodeURIComponent(selected) : undefined;
  const result = useAcademicResource<FamilyReports>(detailQuery);
  const queue = resource.data;
  const card = result.data?.reports[0]?.card;
  return <section className="family-panel report-panel" id="family-report-cards" aria-labelledby="family-report-cards-title">
    <h2 id="family-report-cards-title">Report cards</h2>
    {resource.loading && <AppLoading label="Loading report cards…"/>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {queue && <>
      {queue.reports.length ? <ul className="report-list">{queue.reports.map(report=><li key={report.id}>
        <div className="report-heading"><div><h3>{report.title}</h3>
          <p>{report.class_name} · {report.academic_year}</p>
          {report.published_on && <small>Published {dateLabel(report.published_on)}</small>}</div>
          <button className="button" type="button" aria-expanded={selected===report.id}
            onClick={()=>setSelected(selected===report.id?'':report.id)}>{selected===report.id?'Close report card':'View report card'}</button>
        </div>
        {selected===report.id && <div className="report-preview">
          {result.loading && <AppLoading label="Loading results…"/>}
          {result.error && <p className="error" role="alert">{result.error} <button className="text-button" onClick={result.reload}>Retry</button></p>}
          {card && <>
            <ReportResults card={card}/>
            {report.publisher_name && <p>Approved by {report.publisher_name}, {report.publisher_role ?? 'Principal'}</p>}
            <a className="button" href={detailQuery+'&print=1'} target="_blank" rel="noreferrer">Open print view</a>
          </>}
        </div>}
      </li>)}</ul> : <p>Your school hasn’t published any report cards for this student.</p>}
      <ReportPaging page={page} hasMore={queue.hasMore} busy={resource.loading} change={value=>{setSelected('');setPage(value)}}/>
    </>}
  </section>;
}

function ReportResults({card}:{card:StudentReport}) {
  return <div className="report-results">
    <p><strong>{card.studentName}</strong> · {card.admissionNumber}</p>
    <table><caption className="report-visually-hidden">Assessment results for {card.studentName}</caption>
      <thead><tr><th scope="col">Subject and assessment</th><th scope="col">Result</th></tr></thead>
      <tbody>{card.marks.map((mark,index)=><tr key={index}>
        <th scope="row">{mark.subject}<small>{mark.assessment}</small></th>
        <td>{mark.kind==='Score'?mark.score+' / '+mark.maxScore:mark.kind}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function ReportPaging({page,hasMore,busy,change}:{page:number;hasMore:boolean;busy:boolean;change:(page:number)=>void}) {
  if (!page&&!hasMore) return null;
  return <div className="report-actions">
    <button className="button" type="button" disabled={!page||busy} onClick={()=>change(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={!hasMore||page===10000||busy} onClick={()=>change(page+1)}>Next</button>
  </div>;
}
