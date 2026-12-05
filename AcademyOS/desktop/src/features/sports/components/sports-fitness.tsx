'use client';

import {useState,type FormEvent} from 'react';
import {fitnessStatuses,fitnessUnits,validFitnessValue,type FitnessList,type FitnessProgress,
  type FitnessResult,type FitnessSheet,type FitnessStatus,type FitnessStudent,
} from '@/features/sports/lib/sports-fitness';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsError} from './sports-pe';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/sports/fitness';
const rosterPageSize=30;
type Editor = {id:string;test?:FitnessProgress};
type Draft = {status:FitnessStatus;value:string};

function fitnessUrl(workspaceId:string,view:string,params:Record<string,string>={}) {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,...params});
}

function saveFitness(workspaceId:string,testId:string,action:'create'|'edit'|'save_results',values:Record<string,unknown>) {
  return academicRequest(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...values,workspaceId,testId,action}),
  });
}

export function SportsFitness({workspaceId,readOnly=false}:{workspaceId:string;readOnly?:boolean}) {
  const [campus,setCampus]=useState<{id:string;name:string}>();
  const [page,setPage]=useState(0);
  const [testId,setTestId]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const [message,setMessage]=useState('');
  const list=useAcademicResource<FitnessList>(fitnessUrl(workspaceId,readOnly?'summary':'tests',{
    page:String(page),...(campus?{campus:campus.id}:{}),
  }),true);
  const sheet=useAcademicResource<FitnessSheet>(testId?fitnessUrl(workspaceId,'sheet',{testId}):undefined,true);
  const {data}=list;
  const campusOptions=data?.campuses??(campus?[campus]:[]);
  const campusNames=new Map(data?.campuses.map(item=>[item.id,item.name]));
  const heading=readOnly?'Fitness test progress':'Fitness tests';

  return <section id="sports-fitness" className="arts-assets" aria-labelledby="sports-fitness-title">
    <header className="arts-assets-heading">
      <div><h2 id="sports-fitness-title">{heading}</h2><p>{readOnly
        ?'See how many students in each class have a recorded result or status.'
        :'Create tests for your classes and enter results from the current class roster.'}</p></div>
      {!readOnly && !testId && !!data?.classes.length && <button className="button primary" type="button"
        onClick={()=>setEditor({id:crypto.randomUUID()})}>Create test</button>}
    </header>
    <AppToast message={message||undefined}/>
    {testId ? <>
      <button className="text-button fitness-back" type="button" onClick={()=>{setTestId('');setMessage('');list.reload()}}>
        Back to fitness tests
      </button>
      <SportsError error={sheet.error} reload={sheet.reload}/>
      {sheet.loading && !sheet.data&&<AppLoading label="Loading score sheet…"/>}
      {sheet.data && <FitnessScores key={sheet.data.test.id} workspaceId={workspaceId}
        data={sheet.data} refreshing={sheet.loading} onReload={sheet.reload} onSaved={()=>{
          setMessage('Fitness results saved.');sheet.reload();list.reload();
        }}/>}
    </> : <>
      <div className="arts-assets-filters">
        <select aria-label="Fitness campus" value={campus?.id??''} onChange={event=>{
          setCampus(campusOptions.find(item=>item.id===event.target.value));setPage(0);setMessage('');
        }}>
          <option value="">{readOnly?'All campuses':'All assigned campuses'}</option>
          {campusOptions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <SportsError error={list.error} reload={list.reload}/>
      {list.loading && !data&&<AppLoading label="Loading fitness tests…"/>}
      {data && (data.records.length?<ul className="arts-assets-list" aria-label={heading}>
        {data.records.map(test=><li key={test.id} className="arts-asset-row">
          <div className="arts-asset-main">
            <h3>{test.name}</h3>
            <p>{campusNames.get(test.campusId)} · {test.className} · {dateLabel(test.date)} · {fitnessUnits[test.unit]}</p>
            {test.classAvailable && <p><strong>{test.recorded} of {test.total}</strong> students recorded</p>}
          </div>
          <div className="arts-asset-controls">
            <FitnessProgressBadge test={test} today={data.today}/>
            {!readOnly && <>
              <button className="text-button" type="button" aria-label={'Edit '+test.name+' for '+test.className}
                onClick={()=>setEditor({id:test.id,test})}>Edit test</button>
              <button className="button" type="button" aria-label={'Open scores for '+test.name+' in '+test.className}
                onClick={()=>{setTestId(test.id);setMessage('')}}>Open scores</button>
            </>}
          </div>
        </li>)}
      </ul>:<p className="arts-assets-message">{readOnly?'No fitness tests for the selected campuses.'
        :!data.campuses.length?'Ask your School Admin to assign you to a campus.'
        :!data.classes.length?'Add students to a class at your assigned campus before creating a test.'
        :'Create a fitness test to start recording class results.'}</p>)}
      <Pagination page={page} hasMore={data?.hasMore} onChange={setPage} loading={list.loading}/>
    </>}
    {editor && data && <FitnessTestEditor key={editor.id} workspaceId={workspaceId} data={data} editor={editor}
      campusId={campus?.id} onClose={()=>setEditor(undefined)} onSaved={()=>{
        setMessage(editor.test?'Fitness test updated.':'Fitness test created.');
        setEditor(undefined);setPage(0);list.reload();
      }}/>}
  </section>;
}

function FitnessProgressBadge({test,today}:{test:FitnessProgress;today:string}) {
  if (!test.classAvailable || !test.total) return <Badge tone="neutral">No current roster</Badge>;
  if (test.date>today) return <Badge tone="neutral">Scheduled</Badge>;
  if (test.recorded===test.total) return <Badge tone="sage">Complete</Badge>;
  return <Badge tone={test.recorded?'sand':'neutral'}>{test.recorded?'In progress':'Pending'}</Badge>;
}

function FitnessTestEditor({workspaceId,data,editor,campusId,onClose,onSaved}:{
  workspaceId:string;data:FitnessList;editor:Editor;campusId?:string;onClose:()=>void;onSaved:()=>void;
}) {
  const {test,id}=editor;
  const campuses=data.campuses.filter(campus=>data.classes.some(item=>item.campusId===campus.id));
  const initialCampus=campuses.find(campus=>campus.id===campusId)?.id??(campuses.length===1?campuses[0].id:'');
  const [campus,setCampus]=useState(initialCampus);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const classes=data.classes.filter(item=>item.campusId===campus);
  const title=test?'Edit fitness test':'Create fitness test';

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await saveFitness(workspaceId,id,test?'edit':'create',{date:test?.date,unit:test?.unit,...fields,revision:test?.revision,campusId:campus});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The test could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor"
    onClose={()=>{if(!busy)onClose()}} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={submit}>
      <fieldset disabled={busy}>
        <Field label="Test name"><input name="name" required maxLength={80} defaultValue={test?.name} placeholder="e.g. 50-metre sprint"/></Field>
        {!test && <>
          <Field label="Campus"><select required value={campus} onChange={event=>setCampus(event.target.value)}>
            <option value="">Choose a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field label="Class"><select key={campus} name="classId" required defaultValue={classes.length===1?classes[0].id:''}>
            <option value="">Choose a class</option>
            {classes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
        </>}
        <Field label="Test date"><input name="date" type="date" required disabled={test?.settingsLocked} defaultValue={test?.date??data.today}/></Field>
        <Field label="Unit"><select name="unit" required disabled={test?.settingsLocked} defaultValue={test?.unit??''}>
          <option value="">Choose a unit</option>
          {Object.entries(fitnessUnits).map(([unit,label])=><option key={unit} value={unit}>{label}</option>)}
        </select></Field>
        {test?.settingsLocked && <p className="arts-asset-context">The date and unit are locked while results are recorded.</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button className="button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={busy}>{busy?'Saving…':test?'Save changes':'Create test'}</button>
      </div>
    </form>
  </Modal>;
}

function FitnessScores({workspaceId,data,refreshing,onSaved,onReload}:{
  workspaceId:string;data:FitnessSheet;refreshing:boolean;onSaved:()=>void;onReload:()=>void;
}) {
  const {test,students}=data;
  const unit=fitnessUnits[test.unit];
  const [drafts,setDrafts]=useState(new Map<string,Draft>());
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const canEdit=data.classAvailable && test.date<=data.today;
  const needle=query.trim().toLowerCase();
  const matching=students.filter(student=>(student.name+' '+student.admissionNo).toLowerCase().includes(needle));
  const visiblePage=Math.min(page,Math.max(0,Math.ceil(matching.length/rosterPageSize)-1));
  const visible=matching.slice(visiblePage*rosterPageSize,(visiblePage+1)*rosterPageSize);
  const recorded=students.filter(student=>student.status!=='pending').length;
  const decimalStep=test.unit==='reps'||test.unit==='laps'?1:.01;

  function setResult(student:FitnessStudent,next:Draft) {
    setDrafts(previous=>{
      const updated=new Map(previous);
      const original=student.value?.toString()??'';
      if (student.status===next.status && original===next.value) updated.delete(student.id);
      else updated.set(student.id,next);
      return updated;
    });
    setError('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !drafts.size || busy || refreshing) return;
    const entries:FitnessResult[]=[];
    for (const [studentId,entry] of drafts) {
      const value=entry.status==='measured'?Number(entry.value):null;
      if (entry.status==='measured' && (!entry.value.trim() || !validFitnessValue(value,test.unit))) {
        const student=students.find(item=>item.id===studentId);
        setError('Enter a valid measured result for '+(student?.name??'the student')+'.');
        return;
      }
      entries.push({studentId,status:entry.status,value});
    }
    setBusy(true);setError('');
    try {
      await saveFitness(workspaceId,test.id,'save_results',{revision:test.revision,entries});
      setDrafts(new Map());onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The results could not be saved.');
    } finally {setBusy(false)}
  }

  return <form onSubmit={save} className="fitness-scores">
    <div className="arts-assets-heading">
      <div><h3>{test.name}</h3><p>{test.className} · {dateLabel(test.date)} · {unit}</p></div>
      {canEdit && <button className="button primary" type="submit" disabled={busy||refreshing||!drafts.size}>
        {busy?'Saving…':'Save results'}
      </button>}
    </div>
    <p className="arts-assets-message">{!data.classAvailable?'This class is no longer assigned to this campus.'
      :!canEdit?'Results can be entered on or after the test date.'
      :recorded+' of '+students.length+' students recorded.'}</p>
    {error && <p role="alert" className="error">{error}{drafts.size>0 && <>
      {' '}<button type="button" className="text-button" onClick={()=>{setDrafts(new Map());setError('');onReload()}}>Discard changes and reload</button>
    </>}</p>}
    {students.length>0 && <div className="arts-assets-filters">
      <input type="search" aria-label="Find a student in this class" placeholder="Name or admission number"
        maxLength={100} value={query} onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
    </div>}
    {visible.length?<ul className="arts-assets-list" aria-label="Fitness results by student">
      {visible.map(student=>{
        const entry=drafts.get(student.id)??{status:student.status,value:student.value?.toString()??''};
        return <li key={student.id} className="arts-asset-row">
          <div className="arts-asset-main"><h4>{student.name}</h4><p>{student.admissionNo}</p></div>
          <div className="arts-asset-controls">
            {canEdit ? <>
              <select aria-label={'Status for '+student.name} value={entry.status} disabled={busy||refreshing}
                onChange={event=>{
                  const status=event.target.value as FitnessStatus;
                  setResult(student,{status,value:status==='measured'?entry.value:''});
                }}>
                {Object.entries(fitnessStatuses).map(([status,label])=><option key={status} value={status}>{label}</option>)}
              </select>
              {entry.status==='measured' && <input aria-label={'Result for '+student.name+' in '+unit.toLowerCase()}
                type="number" min={0} max={1000000} step={decimalStep} inputMode={decimalStep===1?'numeric':'decimal'} required
                value={entry.value} disabled={busy||refreshing} onChange={event=>setResult(student,{...entry,value:event.target.value})}/>}
            </>:<Badge tone="neutral">{fitnessStatuses[entry.status]}{entry.value?' · '+entry.value:''}</Badge>}
          </div>
        </li>;
      })}
    </ul>:<p className="arts-assets-message">{query?'No students match that search.':'There are no students on the current class roster.'}</p>}
    <Pagination page={visiblePage} hasMore={(visiblePage+1)*rosterPageSize<matching.length} onChange={setPage} loading={busy}/>
  </form>;
}
