'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useEffect,useState,type FormEvent} from 'react';
import {
  onboardingAccessLabels,onboardingChecks,onboardingFilters,type OnboardingFilter,type OnboardingPage,type OnboardingRecord,
} from '@/features/hr/lib/hr-onboarding';
import {dateLabel} from '@/features/teacher/lib/model';
import {HrProbation} from './hr-probation';
import {Recruitment} from './hr-recruitment';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr/onboarding';

export function HrRecruitmentAndOnboarding({workspaceId}:{workspaceId:string}) {
  const [refresh,setRefresh]=useState(0);
  const [probationRefresh,setProbationRefresh]=useState(0);
  return <>
    <Recruitment workspaceId={workspaceId} onHire={()=>setRefresh(value=>value+1)}/>
    <HrOnboarding workspaceId={workspaceId} refresh={refresh} onSaved={()=>setProbationRefresh(value=>value+1)}/>
    <HrProbation workspaceId={workspaceId} refresh={probationRefresh}/>
  </>;
}

function HrOnboarding({workspaceId,refresh,onSaved}:{workspaceId:string;refresh:number;onSaved:()=>void}) {
  const [filter,setFilter]=useState<OnboardingFilter>('in_progress');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [editing,setEditing]=useState<OnboardingRecord>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,filter,page:String(page),...(campus?{campus}:{})});
  const {data,error,loading,reload}=useAcademicResource<OnboardingPage>(endpoint+'?'+params,true);

  useEffect(()=>{if(refresh>0)reload()},[refresh,reload]);

  function resetList() {
    setPage(0);
    setMessage('');
  }

  return <section id="hr-onboarding" className="arts-assets" aria-labelledby="hr-onboarding-title">
    <header className="arts-assets-heading">
      <div><h2 id="hr-onboarding-title">Onboarding</h2><p>Track the steps each new hire needs before starting.</p></div>
      <button type="button" className="button" disabled={loading} onClick={reload}>Refresh</button>
    </header>
    {!!data?.campuses.length&&<>
      <p className="arts-assets-message">{data.inProgress} in progress · {data.complete} completed</p>
      <div className="arts-assets-filters">
        <select aria-label="Onboarding status" value={filter} onChange={event=>{
          setFilter(event.target.value as OnboardingFilter);resetList();
        }}>
          {Object.entries(onboardingFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
        {(data.campuses.length>1||campus)&&<select aria-label="Onboarding campus" value={campus}
          onChange={event=>{setCampus(event.target.value);resetList()}}>
          <option value="">All assigned campuses</option>
          {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
      </div>
    </>}
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {loading&&!data&&<AppLoading label="Loading new hires…"/>}
    {error&&<p className="error" role="alert">{error}{' '}
      <button type="button" className="text-button" onClick={()=>{setCampus('');resetList();reload()}}>Reload onboarding</button></p>}
    {data&&!data.records.length&&<p className="arts-assets-message">
      {!data.campuses.length?'Ask your School Admin to assign you to a campus.'
        :page>0?'No more hires on this page.'
        :filter==='complete'?'No completed checklists for the selected campuses.'
        :filter==='in_progress'?'No onboarding checklists in progress. New hires appear here when HR records their acceptance.'
        :'No hires recorded for the selected campuses.'}
    </p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label="Hire onboarding checklists">
      {data.records.map(record=><li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main">
          <h3>{record.name}</h3>
          <p>{record.job} · {record.campus}</p>
          <p>{record.joiningOn?<>Joining <time dateTime={record.joiningOn}>{dateLabel(record.joiningOn,{day:'numeric',month:'short',year:'numeric'})}</time></>
            :'Joining date pending'}</p>
          <p><strong>School access</strong>{' · '+onboardingAccessLabels[record.access]}</p>
        </div>
        <div className="arts-asset-controls">
          <Badge tone={record.steps===4?'sage':'sand'}>{record.steps===4?'Completed':record.steps+' of 4 steps complete'}</Badge>
          <button type="button" className="button" aria-label={'Edit onboarding for '+record.name}
            onClick={()=>setEditing(record)}>Edit checklist</button>
        </div>
      </li>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
    {editing&&<OnboardingEditor workspaceId={workspaceId} record={editing} onClose={()=>setEditing(undefined)}
      onReload={()=>{setEditing(undefined);reload()}} onSaved={complete=>{
        setEditing(undefined);setPage(0);setMessage(complete?'Onboarding checklist completed.':'Onboarding checklist saved.');
        reload();onSaved();
      }}/>}
  </section>;
}

function OnboardingEditor({workspaceId,record,onClose,onSaved,onReload}:{
  workspaceId:string;record:OnboardingRecord;onClose:()=>void;onSaved:(complete:boolean)=>void;onReload:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const dismiss=()=>{if(!busy)onClose()};

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const fields=new FormData(event.currentTarget);
    const values={
      joiningOn:fields.get('joiningOn')||null,
      paperwork:fields.has('paperwork'),
      checks:fields.has('checks'),
      induction:fields.has('induction'),
    };
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...values,workspaceId,id:record.id,revision:record.revision})});
      onSaved(!!values.joiningOn&&values.paperwork&&values.checks&&values.induction);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save this checklist.');
    } finally {setBusy(false)}
  }

  return <Modal title="Edit onboarding checklist" eyebrow={record.name} className="arts-asset-editor" onClose={dismiss} closeOnBackdrop={!busy}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{record.job} · {record.campus}</p>
        <Field label="Joining date"><input type="date" name="joiningOn" defaultValue={record.joiningOn??''}/></Field>
        {Object.entries(onboardingChecks).map(([value,label])=><label key={value} className="arts-asset-controls">
          <input type="checkbox" name={value} defaultChecked={record[value as keyof typeof onboardingChecks]}/>
          {label}
        </label>)}
        <p><strong>School access</strong>{' · '+onboardingAccessLabels[record.access]}</p>
        {record.access!=='accepted'&&<p className="arts-asset-context">School Admin manages staff invitations and campus assignments.</p>}
      </fieldset>
      {error&&<p className="error" role="alert">{error}{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload checklist</button></p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={dismiss}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':'Save checklist'}</button>
      </div>
    </form>
  </Modal>;
}
