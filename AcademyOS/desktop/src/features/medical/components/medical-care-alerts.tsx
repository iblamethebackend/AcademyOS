
'use client';

import {useId,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {canteenAllergens,type CanteenAllergen} from '@/features/canteen/lib/canteen';
import {
  careAlertTitleLimit,careAlertInstructionsLimit,type CareAlert,type CareAlertPage,type MedicalCareAlert,type TeacherCareAlert,
} from '@/features/medical/lib/medical-care-alerts';
import {Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './medical-care-alerts.css';
import {AppLoading} from '@/shared/ui/workspace-data';

const staffEndpoint='/api/staff/medical-room/care-alerts';
const foodLabels=Object.entries(canteenAllergens) as [CanteenAllergen,string][];

function AlertError({error,onRetry}:{error?:string;onRetry:()=>void}) {
  return error&&<p className="error" role="alert">{error}{' '}
    <button className="text-button" type="button" onClick={onRetry}>Retry</button></p>;
}

function AlertList<T extends CareAlert>({records,student,actions}:{
  records:T[];student?:(alert:T)=>ReactNode;actions?:(alert:T)=>ReactNode;
}) {
  return <ul className="care-alerts-list" aria-label="Active care alerts">
    {records.map(alert=><li key={alert.id}>
      {student?.(alert)}
      <h3>{alert.title}</h3>
      <p>{alert.instructions}</p>
      {actions?.(alert)}
    </li>)}
  </ul>;
}

function AlertPages({page,hasMore,disabled,onChange}:{
  page:number;hasMore?:boolean;disabled:boolean;onChange:(page:number)=>void;
}) {
  if(!page&&!hasMore)return null;
  return <nav className="arts-assets-pagination" aria-label="Care alert pages">
    <button type="button" className="button" disabled={disabled||!page} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={disabled||!hasMore||page>=10000} onClick={()=>onChange(page+1)}>Next</button>
  </nav>;
}

function CareAlertAllergenEditor({alert,busy,onClose,onSave}:{
  alert:MedicalCareAlert;busy:boolean;onClose:()=>void;onSave:(allergens:CanteenAllergen[]|null)=>void;
}) {
  const [labels,setLabels]=useState(alert.canteenAllergens??[]);
  const [classification,setClassification]=useState(alert.canteenAllergens==null?'unclassified':
    alert.canteenAllergens.length?'labeled':'none');

  return <fieldset disabled={busy} className="care-alert-allergen-editor">
    <legend>Canteen allergen labels</legend>
    <Field label="Classification"><select value={classification} onChange={event=>setClassification(event.target.value)}>
      <option value="unclassified">Needs classification</option>
      <option value="none">No Canteen allergens apply</option>
      <option value="labeled">Select food allergens</option>
    </select></Field>
    {classification==='labeled' && <div className="care-alert-allergen-options" role="group" aria-label="Food allergens">
      {foodLabels.map(([key,label])=><label key={key}>
        <input type="checkbox" checked={labels.includes(key)} onChange={event=>{
          const checked=event.target.checked;
          setLabels(entries=>checked?[...entries,key]:entries.filter(value=>value!==key));
        }}/>{label}
      </label>)}
    </div>}
    <div className="care-alert-actions">
      <button type="button" className="button" onClick={onClose}>Cancel</button>
      <button type="button" className="button primary" disabled={classification==='labeled' && !labels.length}
        onClick={()=>onSave(classification==='unclassified'?null:classification==='none'?[]:labels)}>
        {busy?'Saving…':'Save allergen labels'}
      </button>
    </div>
  </fieldset>;
}

export function StaffCareAlerts({workspaceId,campus,student,onChanged}:{
  workspaceId:string;campus:string;student:string;onChanged:()=>void;
}) {
  const [page,setPage]=useState(0);
  const [draft,setDraft]=useState('');
  const [confirm,setConfirm]=useState('');
  const [editingAllergens,setEditingAllergens]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const formId=useId();
  const titleInput=useRef<HTMLInputElement>(null);
  const addButton=useRef<HTMLButtonElement>(null);
  const resource=useAcademicResource<CareAlertPage<MedicalCareAlert>>(staffEndpoint+'?'+new URLSearchParams({workspaceId,campus,student,page:String(page)}));

  function closeEditor() {
    setDraft('');
    setError('');
    requestAnimationFrame(()=>addButton.current?.focus());
  }

  async function change(action:'publish'|'withdraw'|'classify_allergens',id:string,form?:FormData,
    classification?:{allergens:CanteenAllergen[]|null;expected:CanteenAllergen[]|null}) {
    if(busy)return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await academicRequest(staffEndpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campus,student,id,action,...classification,
          ...(form?{title:form.get('title'),instructions:form.get('instructions')}:{})}),
      });
      if(action==='publish') {closeEditor();setPage(0)}
      else if(action==='withdraw'&&page>0&&resource.data?.records.length===1)setPage(page-1);
      setEditingAllergens('');
      setConfirm('');
      resource.reload();
      onChanged();
      setNotice(action==='publish'?'Care alert published.':action==='withdraw'?'Care alert withdrawn.':'Canteen allergen labels saved.');
    } catch(caught) {
      setError(caught instanceof Error?caught.message:'The care alert could not be saved.');
    } finally {setBusy(false)}
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void change('publish',draft,new FormData(event.currentTarget));
  }

  return <div className="care-alerts" data-ph-no-capture>
    <div className="arts-assets-heading">
      <div><h3>Care alerts</h3><p>Share practical care instructions with this student’s assigned teachers.</p></div>
      <button ref={addButton} type="button" className="button primary"
        disabled={!!draft||!!editingAllergens||busy||resource.loading||!!resource.error} onClick={()=>{
          setDraft(crypto.randomUUID());setConfirm('');setError('');setNotice('');
          requestAnimationFrame(()=>titleInput.current?.focus());
        }}>Add care alert</button>
    </div>
    {draft&&<form className="medical-editor arts-asset-editor" aria-labelledby={formId} onSubmit={submit} autoComplete="off">
      <h4 id={formId}>New care alert</h4>
      <p className="medical-visit-meta">Include only what teachers need to recognise or respond to. Keep full medical details in the health profile.</p>
      <fieldset disabled={busy}>
        <Field label="Alert title"><input ref={titleInput} name="title" required maxLength={careAlertTitleLimit}/></Field>
        <Field label="Instructions for teachers"><textarea name="instructions" required rows={3} maxLength={careAlertInstructionsLimit}/></Field>
      </fieldset>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={closeEditor}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy}>{busy?'Publishing…':'Publish alert'}</button>
      </div>
    </form>}
    {notice&&<p className="arts-assets-message" role="status">{notice}</p>}
    {!draft&&error&&<p className="error" role="alert">{error}</p>}
    <AlertError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<p className="arts-assets-message" role="status">Loading care alerts…</p>}
    {resource.data&&!resource.data.records.length&&<p className="arts-assets-message">No active care alerts for this student.</p>}
    {!!resource.data?.records.length&&<AlertList records={resource.data.records} actions={alert=><>
      <p className="muted">{alert.canteenAllergens==null?'Canteen allergen classification pending':
        alert.canteenAllergens.length?alert.canteenAllergens.map(label=>canteenAllergens[label]).join(', '):'No Canteen allergens apply'}</p>
      {editingAllergens===alert.id
      ? <CareAlertAllergenEditor alert={alert} busy={busy}
          onClose={()=>{setEditingAllergens('');setError('')}}
          onSave={allergens=>void change('classify_allergens',alert.id,undefined,{allergens,expected:alert.canteenAllergens??null})}/>
      : confirm===alert.id
      ? <div className="care-alert-actions"><span>Withdraw this alert?</span>
        <button type="button" className="button" disabled={busy} onClick={()=>{setConfirm('');setError('')}}>Cancel</button>
        <button type="button" className="button danger" disabled={busy}
          onClick={()=>void change('withdraw',alert.id)}>{busy?'Withdrawing…':'Withdraw alert'}</button>
      </div>
      : <div className="care-alert-actions">
          <button type="button" className="text-button" disabled={busy||!!draft||!!editingAllergens}
            aria-label={'Set allergen labels for '+alert.title}
            onClick={()=>{setEditingAllergens(alert.id);setConfirm('');setError('');setNotice('')}}>Set allergen labels</button>
          <button type="button" className="text-button" disabled={busy||!!draft||!!editingAllergens} aria-label={'Withdraw '+alert.title}
            onClick={()=>{setConfirm(alert.id);setError('');setNotice('')}}>Withdraw</button>
        </div>}
    </>}/>}
    <AlertPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading||busy||!!editingAllergens}
      onChange={next=>{setPage(next);setConfirm('');setError('');setNotice('')}}/>
  </div>;
}

export function TeacherCareAlerts({workspaceId,classes}:{workspaceId:string;classes:{id:string;name:string}[]}) {
  const [classId,setClassId]=useState('');
  const [page,setPage]=useState(0);
  const resource=useAcademicResource<CareAlertPage<TeacherCareAlert>>(classes.length
    ? '/api/teacher/care-alerts?'+new URLSearchParams({workspaceId,page:String(page),...(classId?{classId}:{})}):undefined);
  return <div className="tr-panel-body care-alerts" data-ph-no-capture>
    {classes.length>0&&<div className="care-alert-actions">
      {classes.length>1&&<label className="tr-select"><span>Class</span>
        <select aria-label="Class" value={classId} onChange={event=>{setClassId(event.target.value);setPage(0)}}>
          <option value="">All assigned classes</option>
          {classes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
      <button type="button" className="button" onClick={resource.reload} disabled={resource.loading}>Refresh alerts</button>
    </div>}
    <AlertError error={resource.error} onRetry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading care alerts…"/>}
    {!classes.length&&<p>No classes are assigned to you yet.</p>}
    {resource.data&&!resource.data.records.length&&<p>No active care alerts for {classId?'this class':'your assigned classes'}.</p>}
    {!!resource.data?.records.length&&<AlertList records={resource.data.records} student={alert=>
      <p className="care-alert-student"><strong>{alert.studentName}</strong>{alert.className&&<> · {alert.className}</>}</p>}/>}
    <AlertPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading} onChange={setPage}/>
  </div>;
}
