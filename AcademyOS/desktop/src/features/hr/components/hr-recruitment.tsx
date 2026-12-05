'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState,type FormEvent} from 'react';
import {
  recruitmentActions,recruitmentStages,type RecruitmentAction,type RecruitmentCandidate,type RecruitmentPage,type RecruitmentVacancy,
} from '@/features/hr/lib/hr-recruitment';
import {dateLabel} from '@/features/teacher/lib/model';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/hr/recruitment';
type CandidateAction=Exclude<RecruitmentAction,'save_vacancy'|'save_candidate'>;
type Edit =
  | {action:'save_vacancy';id:string;vacancy?:RecruitmentVacancy;campuses:RecruitmentPage<RecruitmentVacancy>['campuses']}
  | {action:'save_candidate';id:string;vacancyId:string;candidate?:RecruitmentCandidate}
  | {action:CandidateAction;candidate:RecruitmentCandidate};
const primaryAction={applied:'shortlist',shortlisted:'interview',interview:'request_offer',offer_approved:'hire'} as const;
const stageTone={applied:'neutral',shortlisted:'neutral',interview:'neutral',offer_pending:'sand',
  offer_approved:'sage',hired:'sage',closed:'neutral'} as const;
const feedback={
  save_vacancy:'Vacancy saved.',save_candidate:'Candidate saved.',shortlist:'Candidate shortlisted.',
  interview:'Interview date saved.',request_offer:'Offer sent to the Director for approval.',
  approve_offer:'Offer approved.',return_offer:'Offer returned to HR.',hire:'Hire recorded.',close_candidate:'Candidacy closed.',
};

export function Recruitment({workspaceId,approvals=false,onHire}:{workspaceId:string;approvals?:boolean;onHire?:()=>void}) {
  const [vacancy,setVacancy]=useState<Pick<RecruitmentVacancy,'id'|'title'>>();
  const [stage,setStage]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Edit>();
  const [message,setMessage]=useState('');
  const params=new URLSearchParams({workspaceId,view:approvals?'offers':vacancy?'candidates':'vacancies',page:String(page)});
  if(vacancy) params.set('vacancyId',vacancy.id);
  if(stage) params.set('stage',stage);
  const resource=useAcademicResource<RecruitmentPage<RecruitmentVacancy|RecruitmentCandidate>>(endpoint+'?'+params,true);
  const {data}=resource;
  const id=approvals?'recruitment-offers':'hr-recruitment';

  function selectOpening(next?:RecruitmentVacancy) {
    setVacancy(next&&{id:next.id,title:next.title});
    setStage('');setPage(0);setMessage('');
  }

  function saveFinished(action:RecruitmentAction) {
    setEditor(undefined);setPage(0);setMessage(feedback[action]);resource.reload();
    if(action==='hire')onHire?.();
  }

  return <section id={id} className="arts-assets" aria-labelledby={id+'-title'}>
    <header className="arts-assets-heading">
      <div><h2 id={id+'-title'}>{approvals?'Recruitment offers':vacancy?data?.opening?.title??vacancy.title:'Recruitment'}</h2>
        <p>{approvals?'Review offer requests from HR.':vacancy?'Record candidates, interviews, and hiring decisions.':
          'Manage vacancies and track recruitment by campus.'}</p></div>
      {!approvals&&<div className="arts-asset-controls">
        {vacancy&&<button type="button" className="button" onClick={()=>selectOpening()}>Back to vacancies</button>}
        {vacancy&&data?.opening?.open&&<button type="button" className="button primary" onClick={()=>setEditor({
          action:'save_candidate',id:crypto.randomUUID(),vacancyId:vacancy.id,
        })}>Add candidate</button>}
        {!vacancy&&!!data?.campuses.length&&<button type="button" className="button primary" onClick={()=>setEditor({
          action:'save_vacancy',id:crypto.randomUUID(),campuses:data.campuses,
        })}>Open vacancy</button>}
      </div>}
    </header>
    {vacancy&&<div className="arts-assets-filters">
      {data?.opening&&!data.opening.open&&<Badge tone="neutral">Vacancy closed</Badge>}
      <select aria-label="Candidate stage" value={stage} onChange={event=>{setStage(event.target.value);setPage(0)}}>
        <option value="">All stages</option>
        {Object.entries(recruitmentStages).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </div>}
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {resource.loading&&!data&&<AppLoading label="Loading recruitment…"/>}
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {data&&!data.records.length&&<p className="arts-assets-message">{approvals?'No recruitment offers awaiting approval.'
      :!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :vacancy?'No candidates at this stage.':'Open a vacancy to start tracking candidates.'}</p>}
    {!!data?.records.length&&<ul className="arts-assets-list" aria-label={approvals?'Offer requests':vacancy?'Candidates':'Vacancies'}>
      {data.records.map(record=>'positions' in record?<li key={record.id} className="arts-asset-row">
        <div className="arts-asset-main"><h3>{record.title}</h3>
          <p>{record.campus} · {record.hired} of {record.positions} filled · {record.reserved} in offer stage</p>
          <p>{record.candidates} {record.candidates===1?'candidate':'candidates'}</p></div>
        <div className="arts-asset-controls">
          <Badge tone={record.open?'sage':'neutral'}>{record.open?'Open':'Closed'}</Badge>
          <button type="button" className="button" aria-label={'Edit '+record.title} onClick={()=>setEditor({
            action:'save_vacancy',id:record.id,vacancy:record,campuses:data.campuses,
          })}>Edit vacancy</button>
          <button type="button" className="button" aria-label={'View candidates for '+record.title}
            onClick={()=>selectOpening(record)}>Candidates</button>
        </div>
      </li>:<CandidateRow key={record.id} candidate={record} approvals={approvals} vacancyOpen={!!data.opening?.open} onEdit={setEditor}/>)}
    </ul>}
    <SportsPagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {editor&&<RecruitmentEditor workspaceId={workspaceId} edit={editor}
      onClose={()=>setEditor(undefined)} onSaved={()=>saveFinished(editor.action)}
      onReload={()=>{setEditor(undefined);resource.reload()}}/>}
  </section>;
}

function CandidateRow({candidate,approvals,vacancyOpen,onEdit}:{
  candidate:RecruitmentCandidate;approvals:boolean;vacancyOpen:boolean;onEdit:(editor:Edit)=>void;
}) {
  const next=primaryAction[candidate.stage as keyof typeof primaryAction];
  return <li className="arts-asset-row">
    <div className="arts-asset-main">
      <h3>{candidate.name}</h3>
      <p>{approvals?candidate.vacancy+' · '+(candidate.campus??'Campus'):candidate.email}</p>
      {candidate.interviewOn&&<p>Interview <time dateTime={candidate.interviewOn}>
        {dateLabel(candidate.interviewOn,{day:'numeric',month:'short',year:'numeric'})}
      </time></p>}
      {candidate.directorNote&&<p><strong>Director’s note</strong>{' '}{candidate.directorNote}</p>}
    </div>
    <div className="arts-asset-controls">
      <Badge tone={stageTone[candidate.stage]}>{recruitmentStages[candidate.stage]}</Badge>
      {approvals?<>
        <button type="button" className="button" onClick={()=>onEdit({action:'return_offer',candidate})}>Return to HR</button>
        <button type="button" className="button primary" onClick={()=>onEdit({action:'approve_offer',candidate})}>Approve offer</button>
      </>:<>
        {!['offer_pending','offer_approved','hired'].includes(candidate.stage)&&<button type="button" className="button" onClick={()=>onEdit({
          action:'save_candidate',candidate,id:candidate.id,vacancyId:candidate.vacancyId,
        })}>Edit candidate</button>}
        {vacancyOpen&&candidate.stage==='interview'&&<button type="button" className="button"
          onClick={()=>onEdit({action:'interview',candidate})}>Reschedule interview</button>}
        {vacancyOpen&&next&&<button type="button" className="button primary"
          onClick={()=>onEdit({action:next,candidate})}>{recruitmentActions[next]}</button>}
        {candidate.stage!=='hired'&&candidate.stage!=='closed'&&<button type="button" className="text-button"
          onClick={()=>onEdit({action:'close_candidate',candidate})}>Close candidacy</button>}
        {candidate.stage==='hired'&&<a href="#hr-onboarding" className="button">View onboarding</a>}
      </>}
    </div>
  </li>;
}

function RecruitmentEditor({workspaceId,edit,onClose,onSaved,onReload}:{
  workspaceId:string;edit:Edit;onClose:()=>void;onSaved:()=>void;onReload:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {action}=edit;
  const title=action==='save_vacancy'?(edit.vacancy?'Edit vacancy':'Open vacancy')
    :action==='save_candidate'?(edit.candidate?'Edit candidate':'Add candidate'):recruitmentActions[action];

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const values=action==='save_vacancy'
      ?{id:edit.id,revision:edit.vacancy?.revision??0,positions:Number(fields.positions),open:fields.open!=='closed'}
      :action==='save_candidate'
      ?{id:edit.id,vacancyId:edit.vacancyId,revision:edit.candidate?.revision??0}
      :{id:edit.candidate.id,vacancyId:edit.candidate.vacancyId,revision:edit.candidate.revision};
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...fields,...values,workspaceId,action})});
      onSaved();
    }catch(caught){setError(caught instanceof Error?caught.message:'Could not save this recruitment change.')}
    finally{setBusy(false)}
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor" closeOnBackdrop={!busy}
    onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {action==='save_vacancy'&&<>
          {edit.vacancy?<p className="arts-asset-context">{edit.vacancy.campus}</p>:
            <Field label="Campus"><select name="campus" required defaultValue={edit.campuses.length===1?edit.campuses[0].id:''}>
              <option value="">Choose a campus</option>
              {edit.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
            </select></Field>}
          <Field label="Job title"><input name="title" required maxLength={100} defaultValue={edit.vacancy?.title}
            readOnly={!!edit.vacancy&&(edit.vacancy.hired+edit.vacancy.reserved>0)}/></Field>
          <Field label="Positions"><input name="positions" type="number" min={1} max={100} step={1} required defaultValue={edit.vacancy?.positions??1}/></Field>
          {edit.vacancy&&<Field label="Vacancy status"><select name="open" defaultValue={edit.vacancy.open?'open':'closed'}>
            <option value="open">Open</option><option value="closed">Closed</option>
          </select></Field>}
        </>}
        {action==='save_candidate'&&<>
          <Field label="Candidate name"><input name="name" required maxLength={100} defaultValue={edit.candidate?.name}/></Field>
          <Field label="Email"><input type="email" name="email" required maxLength={254} defaultValue={edit.candidate?.email??''}/></Field>
        </>}
        {action!=='save_vacancy'&&action!=='save_candidate'&&<>
          <p className="arts-asset-context">{edit.candidate.name} · {edit.candidate.vacancy}</p>
          {action==='interview'&&<Field label="Interview date"><input name="interviewOn" type="date" required defaultValue={edit.candidate.interviewOn??''}/></Field>}
          {(action==='approve_offer'||action==='return_offer')&&<Field label={action==='return_offer'?'Reason for returning':'Decision note (optional)'}>
            <input name="note" maxLength={300} required={action==='return_offer'}/>
          </Field>}
          {action==='hire'&&<p>Record the candidate’s acceptance. School Admin can then invite them from the staff roster.</p>}
          {action==='close_candidate'&&<p>The record will stay in recruitment history. Any reserved position will be released.</p>}
        </>}
      </fieldset>
      {error&&<p role="alert" className="error">{error}{' '}
        <button type="button" className="text-button" onClick={onReload}>Reload recruitment</button></p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Saving…':recruitmentActions[action]}</button>
      </div>
    </form>
  </Modal>;
}
