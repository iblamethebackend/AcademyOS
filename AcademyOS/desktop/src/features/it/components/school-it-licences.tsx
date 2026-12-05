'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {licenceFilters,type LicenceFilter,type SoftwareLicence,type SoftwareLicencePage} from '@/features/it/lib/it-software-licences';
import type {ItCampus} from '@/features/it/lib/school-it';
import {dateLabel} from '@/shared/lib/dates';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';

const endpoint='/api/staff/it/licences';
type LicenceEditor = {id:string;record?:SoftwareLicence};

function expiryLabel(record:SoftwareLicence) {
  if (record.archived) return 'Archived';
  if (!record.daysLeft) return 'Expires today';
  if (record.daysLeft<0) return 'Expired';
  if (record.daysLeft<=30) return 'Expires in '+record.daysLeft+(record.daysLeft===1?' day':' days');
  return 'Current';
}

export function SchoolItLicences({workspaceId,campuses,campusId,active,onReview}:{
  workspaceId:string;campuses:ItCampus[];campusId?:string;active:boolean;onReview:()=>void;
}) {
  const [filter,setFilter]=useState<LicenceFilter>('active');
  const [pagination,setPagination]=useState({campusId,page:0});
  const [editor,setEditor]=useState<LicenceEditor>();
  const [notice,setNotice]=useState('');
  const page=pagination.campusId===campusId?pagination.page:0;
  const params=new URLSearchParams({workspaceId,filter:active?filter:'summary',page:String(active?page:0)});
  if (campusId) params.set('campus',campusId);
  const {data,error,loading,reload}=useAcademicResource<SoftwareLicencePage>(endpoint+'?'+params,true);

  useEffect(()=>{
    function refreshVisible() {if (!document.hidden) reload()}
    const timer=window.setInterval(refreshVisible,60_000);
    document.addEventListener('visibilitychange',refreshVisible);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refreshVisible);
    };
  },[reload]);

  function chooseFilter(next:LicenceFilter) {
    setFilter(next);
    setPagination({campusId,page:0});
    setNotice('');
  }

  const editingCampuses=campusId?campuses.filter(campus=>campus.id===campusId):campuses;
  return <>
    <div role="status" aria-atomic="true">
      {data && (data.expiring>0 || data.expired>0) && <div className="school-it-licence-alert" data-expired={data.expired>0}>
        <div><strong>Software licence expiry reminders</strong>
          <p>{data.expiring} due within 30 days · {data.expired} expired</p></div>
        {(!active || filter!=='attention') && <button className="button" type="button" onClick={()=>{
          chooseFilter('attention');onReview();
        }}>Review expiries</button>}
      </div>}
    </div>
    {error && <p role="alert" className="error">{error}{' '}
      <button className="text-button" type="button" onClick={reload}>Retry</button>
    </p>}
    {active && <div className="school-it-licence-register">
      <header className="arts-assets-heading">
        <h2>Software licences</h2>
        {data && editingCampuses.length>0 && <button type="button" className="button primary"
          onClick={()=>setEditor({id:crypto.randomUUID()})}>Add licence</button>}
      </header>
      <div className="arts-assets-filters">
        <select aria-label="Licence status" value={filter} onChange={event=>chooseFilter(event.target.value as LicenceFilter)}>
          {Object.entries(licenceFilters).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {loading && !data && <p role="status" className="arts-assets-message">Loading software licences…</p>}
      {notice && <p role="status" className="arts-assets-message">{notice}</p>}
      {data && (data.records.length ? <ul className="arts-assets-list" aria-label="Software licences">
        {data.records.map(record=><li className="arts-asset-row school-it-row" key={record.id}>
          <div className="arts-asset-main">
            <h3>{record.software}</h3>
            <p>{campuses.find(campus=>campus.id===record.campusId)?.name}{record.vendor && ' · '+record.vendor}
              {record.seats!==null && ' · '+record.seats+' '+(record.seats===1?'seat':'seats')}</p>
            <p>Expiry <time dateTime={record.expiresOn}>
              {dateLabel(record.expiresOn,{day:'numeric',month:'short',year:'numeric'})}
            </time></p>
          </div>
          <div className="arts-asset-controls">
            <Badge tone={record.archived?'neutral':record.daysLeft<0?'rose':record.daysLeft<=30?'sand':'sage'}>{expiryLabel(record)}</Badge>
            <button className="button" type="button" aria-label={'Edit licence '+record.software}
              onClick={()=>setEditor({id:record.id,record})}>Edit</button>
          </div>
        </li>)}
      </ul>:<p className="arts-assets-message">{!campuses.length?'Ask School Admin to assign you to a campus.'
        :page>0?'There are no more licences on this page.':filter==='attention'?'No licences are expiring soon or expired.'
        :filter==='archived'?'No archived licences.':'No active software licences.'}</p>)}
      <Pagination page={page} hasMore={data?.hasMore} loading={loading} onChange={next=>setPagination({campusId,page:next})}/>
      {editor && <EditLicence key={editor.id} workspaceId={workspaceId} editor={editor} campuses={editingCampuses}
        onClose={()=>setEditor(undefined)} onSaved={archived=>{
          setEditor(undefined);
          if (!editor.record || editor.record.archived!==archived) chooseFilter(archived?'archived':'active');
          setNotice('Licence saved.');
          reload();
        }}/>}
    </div>}
  </>;
}

function EditLicence({workspaceId,editor,campuses,onClose,onSaved}:{
  workspaceId:string;editor:LicenceEditor;campuses:ItCampus[];onClose:()=>void;onSaved:(archived:boolean)=>void;
}) {
  const request=useAcademicRequest();
  const {record}=editor;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields=new FormData(event.currentTarget);
    const seats=fields.get('seats');
    const archived=fields.has('archived');
    setBusy(true);setError('');
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,id:editor.id,revision:record?.revision,campusId:fields.get('campusId'),
        software:fields.get('software'),vendor:fields.get('vendor'),seats:seats?Number(seats):null,
        expiresOn:fields.get('expiresOn'),archived,
      })});
      onSaved(archived);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The licence could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={record?'Edit licence':'Add licence'} eyebrow="" className="arts-asset-editor school-it-editor"
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {record?<p className="arts-asset-context"><strong>Campus</strong> {campuses.find(campus=>campus.id===record.campusId)?.name}</p>
          :<Field label="Campus"><select name="campusId" required defaultValue={campuses.length===1?campuses[0].id:''}>
            <option value="">Choose a campus</option>
            {campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
          </select></Field>}
        <Field label="Software name"><input name="software" required maxLength={120} defaultValue={record?.software}/></Field>
        <Field label="Vendor (optional)"><input name="vendor" maxLength={120} defaultValue={record?.vendor??''}/></Field>
        <div className="arts-asset-fields">
          <Field label="Expiry date"><input name="expiresOn" type="date" min="0001-01-01" max="9999-12-31"
            required defaultValue={record?.expiresOn}/></Field>
          <Field label="Seats (optional)"><input name="seats" type="number" min={1} max={1000000} defaultValue={record?.seats??''}/></Field>
        </div>
        {record && <label className="school-it-licence-archive">
          <input name="archived" type="checkbox" defaultChecked={record.archived}/> Archive licence and stop reminders
        </label>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit">{busy?'Saving…':'Save licence'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
