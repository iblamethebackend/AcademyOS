
'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {
  medicalCallbacks,medicalViews,type GuardianMedicalPage,type MedicalCampus,type MedicalStudent,
  type MedicalSummary,type MedicalVisit,type StaffMedicalPage,type MedicalLeadershipSummary,type MedicalCampusMetrics,
} from '@/features/medical/lib/medical-room';
import {dateLabel,dateFormat} from '@/shared/lib/dates';
import type {MedicalStudentHealthSummary} from '@/features/medical/lib/medical-health-profile';
import {Badge,Field} from '@/shared/ui/primitives';
import {StaffHealthProfiles} from './medical-health-profile';
import {MedicineStock} from './medicine-stock';
import {MedicalCamps} from './medical-camps';
import {MedicalStudentSearch} from './medical-student-search';
import {useAcademicRequest,useAcademicResource,useSampleAcademicData,type AcademicRequest} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './medical-room.css';
import {AppLoading,SummaryStrip} from '@/shared/ui/workspace-data';
import {WorkspaceHeader} from '@/shared/ui/application-shell';

const endpoint='/api/staff/medical-room';
type View=keyof typeof medicalViews;

function visitUrl(workspaceId:string,filters:Record<string,string>) {
  return endpoint+'?'+new URLSearchParams({workspaceId,...filters});
}

function dateTime(timezone:string,instant:string) {
  return dateFormat('en-IN',{timeZone:timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(instant));
}

function MedicalCounts({data,studentHealth,leadership=false}:{data?:MedicalSummary;studentHealth?:MedicalStudentHealthSummary;leadership?:boolean}) {
  const percentage=studentHealth?.studentCount
    ?new Intl.NumberFormat('en-IN',{style:'percent',maximumFractionDigits:1}).format(studentHealth.verifiedCount/studentHealth.studentCount)
    :null;
  const callbacks=data?.counts.callbacks;
  const alerts=studentHealth?.activeCareStudentCount;
  // Leadership summaries carry visit counts only; student health figures stay with the Medical Room.
  return <SummaryStrip label="Medical Room today" entries={[
    {label:'Visits today',value:data?data.counts.today:'—',note:data?'Logged in the infirmary':'Loading visits…'},
    {label:'Pending parent callbacks',value:callbacks??'—',tone:callbacks?'warning':undefined,note:callbacks?'Parents still to be contacted':data?'Every parent contacted':'Loading callbacks…'},
    ...(leadership?[]:[
      {label:'Students with active care alerts',value:typeof alerts==='number'?alerts:'—',note:typeof alerts==='number'?'Shared with their teachers':'Loading health profiles…'},
      {label:'Verified emergency contact',value:studentHealth?percentage??'No students':'—',
        note:studentHealth?percentage?studentHealth.verifiedCount+' of '+studentHealth.studentCount+' students':'No current students at your campuses':'Loading health profiles…'},
    ]),
  ]}/>;
}

function CampusFilter({campuses,value,onChange}:{campuses:MedicalCampus[];value:string;onChange:(id:string)=>void}) {
  if(campuses.length<2)return null;
  return <Field label="Campus"><select value={value} onChange={event=>onChange(event.target.value)}>
    <option value="">All assigned campuses</option>
    {campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
  </select></Field>;
}

function MedicalError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error&&<p className="error" role="alert">{error}{' '}
    <button className="text-button" type="button" onClick={onRetry}>Retry</button></p>;
}

function VisitPages({page,hasMore,loading,onChange}:{page:number;hasMore?:boolean;loading:boolean;onChange:(p:number)=>void}) {
  if(page===0&&!hasMore)return null;
  return <nav className="arts-assets-pagination" aria-label="Visit history pages">
    <button className="button" type="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={!hasMore||loading||page>=10000} onClick={()=>onChange(page+1)}>Next</button>
  </nav>;
}

function VisitNotes({visit,timezone}:{visit:MedicalVisit;timezone:string}) {
  return <>
    <dl className="medical-visit-notes">
      <div><dt>Reason for visit</dt><dd>{visit.reason}</dd></div>
      <div><dt>Care given</dt><dd>{visit.careGiven}</dd></div>
    </dl>
    {(visit.sentHome||visit.contactedAt)&&<p className="medical-visit-meta">
      {visit.sentHome?'Sent home':''}{visit.sentHome&&visit.contactedAt?' · ':''}
      {visit.contactedAt&&<>Parent contacted <time dateTime={visit.contactedAt}>{dateTime(timezone,visit.contactedAt)}</time></>}
    </p>}
  </>;
}

export function MedicalRoom({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const sample=useSampleAcademicData();
  const [campus,setCampus]=useState('');
  const [view,setView]=useState<View>('log');
  const [on,setOn]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<string>();
  const [callback,setCallback]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const addButton=useRef<HTMLButtonElement>(null);
  const resource=useAcademicResource<StaffMedicalPage>(visitUrl(workspaceId,{
    view,page:String(page),...(campus?{campus}:{}),...(on&&view==='log'?{on}:{}),
  }));
  const {data}=resource;
  const studentHealth=useAcademicResource<MedicalStudentHealthSummary>(
    endpoint+'/emergency-contact-summary?'+new URLSearchParams({workspaceId,...(campus?{campus}:{})}),
  );
  // Keep campus choices and today's date stable while a filter is loading, without retaining visit records.
  const context=useAcademicResource<Pick<MedicalSummary,'campuses'|'today'>>(visitUrl(workspaceId,{view:'context'}),true);
  const campuses=context.data?.campuses??data?.campuses??[];

  function closeEditor() {
    setEditor(undefined);
    requestAnimationFrame(()=>addButton.current?.focus());
  }

  async function contacted(id:string) {
    setCallback(id);
    setMessage('');
    setError('');
    try {
      await saveVisit(request,{workspaceId,id,action:'complete_callback'});
      if(view==='callbacks'&&page>0&&data?.records.length===1)setPage(page-1);
      resource.reload();
      setMessage('Parent contact recorded.');
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not record parent contact.');
    } finally { setCallback(''); }
  }

  return <><div className="app-summary">
    <WorkspaceHeader title="Medical Room" description="Today's infirmary visits, parent callbacks and the students who need extra care."
      actions={<button ref={addButton} type="button" className="button primary" disabled={!campuses.length||!!editor||!!callback}
        onClick={()=>{setEditor(crypto.randomUUID());setError('');setMessage('')}}>Log a visit</button>}/>
    <MedicalCounts data={data} studentHealth={studentHealth.data}/>
  </div>
  <section id="medical-room" className="arts-assets medical-room" aria-labelledby="medical-room-title" data-ph-no-capture data-ph-no-record>
    <header className="arts-assets-heading">
      <div><h2 id="medical-room-title">Visit log</h2><p>Each visit records the reason, the care given and whether a parent has been called.</p></div>
      <button className="button" type="button" onClick={()=>{resource.reload();studentHealth.reload();}}
        disabled={resource.loading||studentHealth.loading||!!callback}>Refresh</button>
    </header>
    {editor&&<VisitEditor workspaceId={workspaceId} id={editor} campuses={campuses} campusFilter={campus}
      onClose={closeEditor} onSaved={savedCampus=>{
        closeEditor();setCampus(campus?savedCampus:'');setView('log');setOn('');setPage(0);resource.reload();setMessage('Infirmary visit saved.');
      }}/>}
    <MedicalError error={studentHealth.error} onRetry={studentHealth.reload}/>
    <div className="medical-toolbar">
      <nav className="arts-assets-tabs" aria-label="Medical Room views">
        {(Object.keys(medicalViews) as View[]).map(option=><button key={option} type="button" className="button"
          aria-pressed={view===option} disabled={!!callback} onClick={()=>{setView(option);setPage(0);setError('');setMessage('')}}>
          {medicalViews[option]}
        </button>)}
      </nav>
      <fieldset className="medical-filters" disabled={!!callback}>
        <CampusFilter campuses={campuses} value={campus} onChange={value=>{setCampus(value);setPage(0)}}/>
        {view==='log'&&(context.data||data)&&<Field label="Visit date"><input type="date" max={(data??context.data)?.today}
          value={on||(data??context.data)?.today||''} onChange={event=>{setOn(event.target.value);setPage(0)}}/></Field>}
      </fieldset>
    </div>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <MedicalError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading visits…"/>}
    {data&&!data.records.length&&<p className="arts-assets-message">{!campuses.length?'Ask your School Admin to assign you to a campus.'
      :view==='callbacks'?'No parent callbacks are pending.':'No visits recorded for this date.'}</p>}
    {data&&data.records.length>0&&<ul className="arts-assets-list" aria-label={medicalViews[view]}>
      {data.records.map(visit=><li key={visit.id} className="medical-visit">
        <div className="medical-visit-header">
          <div><h3>{visit.studentName}</h3><p className="medical-visit-meta">
            <time dateTime={visit.visitedAt}>{dateTime(data.timezone,visit.visitedAt)}</time>
            {' · '}{campuses.find(item=>item.id===visit.campusId)?.name}
          </p></div>
          <Badge tone={visit.callback==='pending'?'sand':visit.callback==='contacted'?'sage':'neutral'}>{medicalCallbacks[visit.callback]}</Badge>
        </div>
        <VisitNotes visit={visit} timezone={data.timezone}/>
        {visit.callback==='pending'&&<button type="button" className="button" disabled={!!callback}
          aria-label={'Mark parent contacted for '+visit.studentName} onClick={()=>void contacted(visit.id)}>
          {callback===visit.id?'Saving…':'Mark parent contacted'}
        </button>}
      </li>)}
    </ul>}
    <VisitPages page={page} hasMore={data?.hasMore} loading={resource.loading||!!callback} onChange={setPage}/>
  </section>
    <div className="dept-columns">
      {!sample&&<StaffHealthProfiles workspaceId={workspaceId} campuses={campuses} loading={context.loading&&!data}
        error={context.error} onRetry={context.reload} onStudentHealthChanged={studentHealth.reload}/>}
      <MedicalCamps workspaceId={workspaceId} campuses={campuses} loading={context.loading&&!data} error={context.error} onRetry={context.reload}/>
    </div>
    <MedicineStock workspaceId={workspaceId} campuses={campuses} loading={context.loading&&!data} error={context.error} onRetry={context.reload}/>
  </>;
}

function saveVisit(request:AcademicRequest,values:Record<string,unknown>) {
  return request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
}

function VisitEditor({workspaceId,id,campuses,campusFilter,onClose,onSaved}:{
  workspaceId:string;id:string;campuses:MedicalCampus[];campusFilter:string;onClose:()=>void;onSaved:(campus:string)=>void;
}) {
  const request=useAcademicRequest();
  const [campus,setCampus]=useState(campusFilter||(campuses.length===1?campuses[0].id:''));

  const [student,setStudent]=useState<MedicalStudent>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const firstField=useRef<HTMLSelectElement>(null);
  const searchInput=useRef<HTMLInputElement>(null);

  useEffect(()=>{firstField.current?.focus()},[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!student||!campus||saving)return;
    const form=new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      await saveVisit(request,{workspaceId,id,action:'record',campusId:campus,studentId:student.id,reason:form.get('reason'),
        careGiven:form.get('careGiven'),sentHome:form.get('sentHome')==='on',callback:form.get('callback')});
      onSaved(campus);
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'Could not save the visit.');
      setSaving(false);
    }
  }

  return <form className="medical-editor arts-asset-editor" onSubmit={submit} aria-labelledby="medical-editor-title" autoComplete="off">
    <h3 id="medical-editor-title">Log an infirmary visit</h3>
    <fieldset disabled={saving}>
      <Field label="Student’s campus"><select ref={firstField} required value={campus} onChange={event=>{
        setCampus(event.target.value);setStudent(undefined);
      }}>
        <option value="">Choose a campus</option>
        {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      {student?<div className="medical-student"><span><strong>{student.name}</strong> {student.reference}</span>
        <button type="button" className="text-button" onClick={()=>{setStudent(undefined);requestAnimationFrame(()=>searchInput.current?.focus())}}>
          Change student
        </button>
      </div>:<MedicalStudentSearch key={campus} workspaceId={workspaceId} campus={campus} inputRef={searchInput} onSelect={item=>{
        setStudent(item);
        requestAnimationFrame(()=>document.getElementById('medical-visit-reason')?.focus());
      }}/>}
      <p className="medical-visit-meta">Linked parents can see the reason for the visit and the care given.</p>
      <Field label="Reason for visit"><textarea id="medical-visit-reason" name="reason" required rows={2} maxLength={1000}/></Field>
      <Field label="Care given"><textarea name="careGiven" required rows={3} maxLength={1600}/></Field>
      <Field label="Parent callback"><select name="callback" defaultValue="not_needed">
        {Object.entries(medicalCallbacks).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></Field>
      <label className="medical-check"><input type="checkbox" name="sentHome"/> Student was sent home</label>
    </fieldset>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="arts-asset-form-actions">
      <button type="button" className="button" disabled={saving} onClick={onClose}>Cancel</button>
      <button type="submit" className="button primary" disabled={saving||!student}>{saving?'Saving…':'Save visit'}</button>
    </div>
  </form>;
}

function LeadershipCampusMetrics({campuses}:{campuses:MedicalCampusMetrics[]}) {
  const maxVisits=Math.max(1,...campuses.flatMap(campus=>campus.visitWeeks.map(week=>week.visits)));
  return <div className="medical-leadership-activity">
    <p className="medical-visit-meta">Visit trends cover the last four weeks, including today. Vaccination coverage is the share of current students with a recorded camp vaccination at their campus.</p>
    {campuses.map(campus=>{
      const rate=campus.students?campus.vaccinated/campus.students:0;
      return <article key={campus.campusId} className="medical-campus-metrics" aria-labelledby={'medical-metrics-'+campus.campusId}>
        <h3 id={'medical-metrics-'+campus.campusId}>{campus.campusName}</h3>
        <div className="medical-campus-metrics-grid">
          <section aria-label="Weekly infirmary visits">
            <h4>Weekly infirmary visits</h4>
            <ul className="medical-visit-trend" aria-label="Infirmary visits by week">
              {campus.visitWeeks.map(week=><li key={week.from}>
                <strong>{week.visits}<span className="medical-trend-detail"> visits</span></strong>
                <div className="medical-visit-trend-track" aria-hidden="true">
                  <span style={{height:(week.visits/maxVisits*100)+'%'}}/>
                </div>
                <span>{dateLabel(week.from)}<span className="medical-trend-detail"> through {dateLabel(week.through)}</span></span>
              </li>)}
            </ul>
          </section>
          <section aria-label="Vaccination coverage">
            <h4>Vaccination coverage</h4>
            {campus.students?<div className="medical-vaccination-coverage">
              <strong>{new Intl.NumberFormat('en-IN',{style:'percent',maximumFractionDigits:1}).format(rate)}</strong>
              <span>{campus.vaccinated} of {campus.students} students</span>
              <div className="medical-vaccination-track" aria-hidden="true"><span style={{width:(rate*100)+'%'}}/></div>
            </div>:<p className="medical-visit-meta">No students assigned to this campus.</p>}
          </section>
        </div>
      </article>;
    })}
  </div>;
}

export function MedicalRoomSummary({workspaceId,audience}:{workspaceId:string;audience:'director'|'principal'}) {
  const [campus,setCampus]=useState('');
  const resource=useAcademicResource<MedicalLeadershipSummary>(visitUrl(workspaceId,{
    view:'summary',audience,...(campus?{campus}:{}),
  }));
  const [campuses,setCampuses]=useState<MedicalCampus[]>([]);
  useEffect(()=>{if(resource.data)setCampuses(resource.data.campuses)},[resource.data]);
  return <section className="arts-assets medical-room" id="medical-room-summary" aria-labelledby="medical-summary-title" data-ph-no-capture data-ph-no-record>
    <header className="arts-assets-heading"><div><h2 id="medical-summary-title">Medical Room activity</h2>
      <p>Infirmary visits, pending callbacks, and vaccination coverage by campus.</p></div>
      <button type="button" className="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>
    </header>
    <div className="arts-assets-filters medical-filters">
      <CampusFilter campuses={campuses} value={campus} onChange={setCampus}/>
    </div>
    <MedicalError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<p className="arts-assets-message" role="status">Loading Medical Room activity…</p>}
    {resource.data&&(resource.data.campuses.length
      ?<>
        <MedicalCounts data={resource.data} leadership/>
        {!!resource.data.campusMetrics?.length&&<LeadershipCampusMetrics campuses={resource.data.campusMetrics}/>}
      </>
      :<p className="arts-assets-message">No campuses are assigned to this view.</p>)}
  </section>;
}

export function FamilyMedicalVisits({link}:{link:string}) {
  const [open,setOpen]=useState(false);
  const [page,setPage]=useState(0);
  const resource=useAcademicResource<GuardianMedicalPage>(open?'/api/family/medical-room?'+new URLSearchParams({link,page:String(page)}):undefined);
  return <section className="family-panel medical-room" id="family-medical-visits" aria-labelledby="family-medical-title" data-ph-no-capture>
    <header className="arts-assets-heading"><h2 id="family-medical-title">Medical room visits</h2>
      <button className="button" type="button" aria-expanded={open} aria-controls="family-medical-history" onClick={()=>{
        setOpen(!open);setPage(0);if(!open)resource.reload();
      }}>{open?'Hide visit history':'View visit history'}</button>
    </header>
    <div id="family-medical-history" hidden={!open}>
      <MedicalError error={resource.error} onRetry={resource.reload}/>
      {resource.loading&&<AppLoading label="Loading visit history…"/>}
      {resource.data&&!resource.data.records.length&&<p>No visits have been recorded.</p>}
      {!!resource.data?.records.length&&<ul className="arts-assets-list" aria-label="Your child’s visits">
        {resource.data.records.map(visit=><li key={visit.id} className="medical-visit">
          <h3><time dateTime={visit.visitedAt}>{dateTime(resource.data!.timezone,visit.visitedAt)}</time></h3>
          <VisitNotes visit={visit} timezone={resource.data!.timezone}/>
        </li>)}
      </ul>}
      <VisitPages page={page} hasMore={resource.data?.hasMore} loading={resource.loading} onChange={setPage}/>
    </div>
  </section>;
}
