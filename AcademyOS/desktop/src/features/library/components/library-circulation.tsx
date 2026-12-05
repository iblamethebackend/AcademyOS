'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {BookOpen,CheckCircle2,Inbox,Search} from 'lucide-react';
import {AppEmpty,AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {libraryTabs,type LibraryAction,type LibraryCopy,type LibraryLoan,type LibraryPage,type LibraryStudent,type LibraryTab,type LibraryTitle} from '@/features/library/lib/library';
import {dateLabel} from '@/shared/lib/dates';
import {Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './library-circulation.css';

const endpoint='/api/staff/library';
const actionText:Record<LibraryAction,{label:string;success:string}> = {
  add_book:{label:'Add title',success:'Title added to the catalogue.'},
  edit_book:{label:'Edit title',success:'Title updated.'},
  add_copy:{label:'Add copy',success:'Copy added.'},
  checkout:{label:'Check out copy',success:'Copy checked out.'},
  return:{label:'Return copy',success:'Copy returned.'},
};
type Editor = {action:LibraryAction;id:string;book?:LibraryTitle;copy?:LibraryCopy;loan?:LibraryLoan};
const empties:Record<LibraryTab,string> = {
  catalogue:'Add a title, then register its individual copies.',
  loans:'No copies are currently on loan.',
  overdue:'No overdue loans.',
  history:'Returned copies will appear here.',
};

export function LibraryCirculation({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const [tab,setTab] = useState<LibraryTab>('catalogue');
  const [page,setPage] = useState(0);
  const [query,setQuery] = useState('');
  const [expanded,setExpanded] = useState('');
  const [copyPage,setCopyPage] = useState(0);
  const [copyQuery,setCopyQuery] = useState('');
  const [editor,setEditor] = useState<Editor>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const queryFor = (view:string,page:number,q:string,book?:string)=>endpoint+'?'+new URLSearchParams({
    workspaceId,view,page:String(page),q,...(book?{book}:{}),
  });
  const resource = useAcademicResource<LibraryPage<LibraryTitle|LibraryLoan>>(queryFor(tab,page,query),true);
  const copies = useAcademicResource<LibraryPage<LibraryCopy>>(expanded ? queryFor('copies',copyPage,copyQuery,expanded) : undefined,true);
  const records = resource.data;

  function showCopies(id:string) {
    setExpanded(id);setCopyPage(0);setCopyQuery('');
  }
  function changeTab(next:LibraryTab) {
    if (next===tab) return;
    setTab(next);setPage(0);setQuery('');setMessage('');showCopies('');
  }
  function open(action:LibraryAction,details:Pick<Editor,'book'|'copy'|'loan'>={}) {
    setError('');
    const target=action==='edit_book'?details.book?.id:action==='return'?details.loan?.id:undefined;
    setEditor({action,id:target ?? crypto.randomUUID(),...details});
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);setError('');setMessage('');
    try {
      const {action,id,book,copy}=editor;
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...Object.fromEntries(new FormData(event.currentTarget)),workspaceId,id,action,
        bookId:book?.id,copyId:copy?.id,revision:book?.revision,
      })});
      setEditor(undefined);setMessage(actionText[action].success);
      if (action==='return' && records?.records.length===1 && page>0) setPage(page-1);
      resource.reload();
      if (expanded) copies.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The library change could not be saved.');
    } finally {setBusy(false)}
  }

  const overdueView = tab==='overdue';
  return <section id="library-circulation" className="staff-card library-panel" aria-labelledby="library-circulation-title">
    <header className="library-desk-head">
      <div>
        <h2 id="library-circulation-title">Circulation desk</h2>
        <p>Check out copies from the catalogue, take returns from the loan list and follow up overdue books.</p>
      </div>
      {tab==='catalogue' && <button type="button" className="button primary" onClick={()=>open('add_book')}>Add title</button>}
    </header>
    <div className="library-desk-bar">
      <nav className="library-tabs" aria-label="Library views">
        {(Object.keys(libraryTabs) as LibraryTab[]).map(key=><button className="button" key={key} type="button"
          aria-pressed={key===tab} onClick={()=>changeTab(key)}>{libraryTabs[key]}</button>)}
      </nav>
      <LibrarySearch key={tab} label={tab==='catalogue'?'Search catalogue':'Search loans'}
        placeholder={tab==='catalogue'?'Title, author, ISBN or copy code':'Title, copy code or student'} onSearch={value=>{
          setQuery(value);setPage(0);showCopies('');
        }}/>
    </div>
    <AppToast message={message||undefined}/>
    {resource.loading && !records && <AppLoading label="Loading library records…" variant="skeleton"/>}
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {records && <>
      {records.records.length ? <ul className="library-records" data-view={tab}>{records.records.map(record=>'copies' in record
        ? <li key={record.id}>
          <div className="library-row">
            <div className="library-row-main">
              <h3>{record.title}</h3>
              {(record.author||record.isbn) && <p>{[record.author,record.isbn?'ISBN '+record.isbn:''].filter(Boolean).join(' · ')}</p>}
            </div>
            <span className="library-availability" data-none={record.copies-record.onLoan<=0 || undefined}>
              <strong>{record.copies-record.onLoan}</strong> of {record.copies} available
            </span>
            <div className="library-actions">
              <button type="button" className="button" aria-expanded={expanded===record.id} onClick={()=>showCopies(expanded===record.id?'':record.id)}>
                {expanded===record.id?'Close copies':'View copies'}
              </button>
              <button type="button" className="text-button" onClick={()=>open('edit_book',{book:record})}>Edit title</button>
            </div>
          </div>
          {expanded===record.id && <div className="library-copies">
            <div className="library-copies-head">
              <h4>Copies</h4>
              <button type="button" className="button" onClick={()=>open('add_copy',{book:record})}>Add copy</button>
            </div>
            {(record.copies>20||copyQuery) && <LibrarySearch key={record.id} label="Search copy codes" placeholder="Enter a copy code"
              onSearch={value=>{setCopyQuery(value);setCopyPage(0)}}/>}
            {copies.loading && !copies.data && <AppLoading label="Loading copies…"/>}
            {copies.error && <AppError message={copies.error} onRetry={copies.reload}/>}
            {copies.data && <>
              {copies.data.records.length ? <ul className="library-copy-list">
                {copies.data.records.map(copy=><li key={copy.id}>
                  <div><strong>{copy.code}</strong>{copy.dueOn && <small>Due back {dateLabel(copy.dueOn)}</small>}</div>
                  {copy.dueOn ? <span className="library-copy-state">On loan</span> : <button type="button" className="button"
                    onClick={()=>open('checkout',{book:record,copy})}>Check out copy</button>}
                </li>)}
              </ul> : <p className="library-empty-line">{copyQuery?'No copies match this code.':'No copies registered for this title.'}</p>}
              <LibraryPaging page={copyPage} hasMore={copies.data.hasMore} busy={copies.loading} change={setCopyPage}/>
            </>}
          </div>}
        </li>
        : <li key={record.id}>
          <div className="library-row" data-overdue={record.overdue || undefined}>
            <div className="library-row-main">
              <h3>{record.title}</h3>
              <p>{record.code} · {record.studentName}{record.admissionNumber?' · '+record.admissionNumber:''}</p>
            </div>
            <span className="library-due">
              {record.returnedOn ? <>Returned {dateLabel(record.returnedOn)}</> : record.overdue ? <><strong>Overdue</strong> · due {dateLabel(record.dueOn)}</> : <>Due {dateLabel(record.dueOn)}</>}
              <small>Checked out {dateLabel(record.issuedOn)}{record.returnedOn && ' · due '+dateLabel(record.dueOn)}</small>
            </span>
            {!record.returnedOn && <div className="library-actions"><button type="button" className={'button'+(overdueView?' primary':'')}
              onClick={()=>open('return',{loan:record})}>Return copy</button></div>}
          </div>
        </li>
      )}</ul> : <AppEmpty compact icon={tab==='catalogue'?BookOpen:tab==='overdue'?CheckCircle2:Inbox}
        title={query?'No matches':tab==='catalogue'?'The catalogue is empty':tab==='overdue'?'Nothing overdue':tab==='loans'?'No copies on loan':'No returns yet'}>
        {query?'No records match your search.':empties[tab]}</AppEmpty>}
      <LibraryPaging page={page} hasMore={records.hasMore} busy={resource.loading} change={value=>{setPage(value);showCopies('')}}/>
    </>}
    {editor && <LibraryEditor key={editor.id} editor={editor} workspaceId={workspaceId}
      today={records?.today ?? copies.data?.today} busy={busy} error={error} onSave={save}
      onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function LibrarySearch({label,placeholder,onSearch}:{label:string;placeholder:string;onSearch:(q:string)=>void}) {
  return <form className="library-search" role="search" onSubmit={event=>{
    event.preventDefault();onSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim());
  }}>
    <label className="library-search-field"><Search size={14} aria-hidden="true"/>
      <input type="search" name="q" aria-label={label} placeholder={placeholder} maxLength={100}/></label>
    <button type="submit" className="button">Search</button>
  </form>;
}

function LibraryPaging({page,hasMore,busy,change}:{page:number;hasMore:boolean;busy:boolean;change:(page:number)=>void}) {
  if (!page && !hasMore) return null;
  return <div className="library-paging">
    <button type="button" className="button" disabled={!page||busy} onClick={()=>change(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!hasMore||page===10000||busy} onClick={()=>change(page+1)}>Next</button>
  </div>;
}

function BorrowerFields({workspaceId,today}:{workspaceId:string;today?:string}) {
  const [query,setQuery] = useState('');
  const [student,setStudent] = useState('');
  const deferredQuery = useDebouncedValue(query.trim());
  const resource = useAcademicResource<{students:LibraryStudent[]}>(endpoint+'?'+new URLSearchParams({workspaceId,view:'students',q:deferredQuery}));
  return <>
    <Field label="Find a student" hint="Search by name or admission number."><input type="search" maxLength={100} value={query}
      onChange={event=>{setQuery(event.target.value);setStudent('')}}/></Field>
    {resource.error && <p role="alert" className="error">{resource.error} <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    <Field label="Student"><select name="studentId" required value={student} onChange={event=>setStudent(event.target.value)}>
      <option value="">{resource.loading?'Loading students…':resource.data?.students.length?'Choose a student':'No matching students'}</option>
      {resource.data?.students.map(person=><option key={person.id} value={person.id}>
        {[person.name,person.admissionNo,person.grade].filter(Boolean).join(' · ')}
      </option>)}
    </select></Field>
    <Field label="Due date"><input name="dueOn" type="date" required min={today} defaultValue={today?shiftSchoolDate(today,14):undefined}/></Field>
  </>;
}

function LibraryEditor({editor,workspaceId,today,busy,error,onSave,onClose}:{
  editor:Editor;workspaceId:string;today?:string;busy:boolean;error:string;onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,book,copy,loan}=editor;
  const title=actionText[action].label;
  return <Modal title={title} eyebrow="" onClose={onClose} closeOnBackdrop={!busy}>
    <form className="modal-body library-form" onSubmit={onSave}>
      <fieldset disabled={busy}>
        {(action==='add_book'||action==='edit_book') && <>
          <Field label="Title"><input name="title" required maxLength={160} defaultValue={book?.title}/></Field>
          <Field label="Author (optional)"><input name="author" maxLength={120} defaultValue={book?.author}/></Field>
          <Field label="ISBN (optional)"><input name="isbn" maxLength={35} defaultValue={book?.isbn ?? ''}/></Field>
        </>}
        {action==='add_copy' && <>
          <p>{book?.title}</p>
          <Field label="Copy code" hint="Use the accession number or code printed on this copy.">
            <input name="code" required maxLength={48}/>
          </Field>
        </>}
        {action==='checkout' && <>
          <p>{book?.title} · {copy?.code}</p>
          <BorrowerFields workspaceId={workspaceId} today={today}/>
        </>}
        {action==='return' && <p>{loan?.title} · {loan?.code}{loan?.studentName?' · '+loan.studentName:''}</p>}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="form-actions">
        <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':title}</button>
      </div>
    </form>
  </Modal>;
}
