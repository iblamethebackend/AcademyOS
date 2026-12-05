'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {
  deviceStatuses,ticketPriorities,ticketStatuses,type ItCampus,type ItDashboard,type ItDevice,type ItTicket,type ItView,
} from '@/features/it/lib/school-it';
import {dateLabel} from '@/features/teacher/lib/model';
import {SchoolItLicences} from './school-it-licences';
import {SchoolItNetworkBackups} from './school-it-network-backups';
import {ScienceLabs} from '@/features/labs/components/science-labs';
import {ItPasswordResetQueue} from './it-password-reset-requests';
import {SportsPagination} from '@/features/sports/components/sports-pe';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {WorkspaceHeader} from '@/shared/ui/application-shell';
import {Metrics} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './school-it.css';

const endpoint='/api/staff/it';
const viewLabels={tickets:'Helpdesk',devices:'Device register'} as const;
const defaultFilter={tickets:'active',devices:'all'} as const;
type Editor =
  | {kind:'ticket';id:string;record?:ItTicket}
  | {kind:'device';id:string;record?:ItDevice};

function Options({values}:{values:Readonly<Record<string,string>>}) {
  return <>{Object.entries(values).map(([value,label])=><option key={value} value={value}>{label}</option>)}</>;
}

export function SchoolIt({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<ItView>('tickets');
  const [licencesOpen,setLicencesOpen]=useState(false);
  const [campus,setCampus]=useState<ItCampus>();
  const [status,setStatus]=useState<string>(defaultFilter.tickets);
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const search=useDebouncedValue(query.trim());
  const params=new URLSearchParams({workspaceId,view,status,q:search,page:String(page)});
  if (campus) params.set('campus',campus.id);
  const {data,error,loading,reload}=useAcademicResource<ItDashboard>(endpoint+'?'+params);
  const campuses=data?.campuses??(campus?[campus]:[]);
  const counts=data?.counts;
  const ticketView=view==='tickets';

  function chooseView(next:ItView) {
    setLicencesOpen(false);setView(next);setStatus(defaultFilter[next]);setQuery('');setPage(0);setNotice('');
  }

  return <section className="app-data-stack school-it" aria-label="IT and systems">
    <div className="app-summary">
      <WorkspaceHeader title="IT and systems" description="Track tech support, devices, software, network outages and backups at your campuses." actions={
        <Field label="Campus">
          <select value={campus?.id??''} onChange={event=>{
            setCampus(campuses.find(item=>item.id===event.target.value));setPage(0);setNotice('');
          }}>
            <option value="">All assigned campuses</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
      }/>
      <Metrics entries={[
        {label:'Open tickets',value:counts?.openTickets??'—',note:counts?counts.urgentTickets+' urgent':'Includes tickets in progress'},
        {label:'Devices in service',value:counts?.inService??'—',note:'Working devices on the register'},
        {label:'Needs repair',value:counts?.needsRepair??'—',note:'Reported faulty, not yet fixed'},
        {label:'Out of service',value:counts?.outOfService??'—',note:counts?.retired?counts.retired+' retired':'Not available for use'},
      ]}/>
    </div>
    <section className="arts-assets" id="it-register" aria-label="IT registers">
      {!licencesOpen && <header className="arts-assets-heading">
        <h2>{viewLabels[view]}</h2>
        {data && campuses.length>0 && <button type="button" className="button primary" onClick={()=>{
          setEditor({kind:ticketView?'ticket':'device',id:crypto.randomUUID()});
        }}>{ticketView?'New ticket':'Register device'}</button>}
      </header>}
      <nav className="arts-assets-tabs" aria-label="IT work areas">
        {(Object.keys(viewLabels) as ItView[]).map(item=><button type="button" className="button" key={item}
          aria-pressed={!licencesOpen&&view===item} onClick={()=>chooseView(item)}>{viewLabels[item]}</button>)}
        <button type="button" className="button" aria-pressed={licencesOpen} onClick={()=>setLicencesOpen(true)}>Software licences</button>
      </nav>
      <SchoolItLicences workspaceId={workspaceId} campuses={campuses} campusId={campus?.id}
        active={licencesOpen} onReview={()=>setLicencesOpen(true)}/>
      {!licencesOpen && <><div className="arts-assets-filters">
        <input type="search" aria-label={ticketView?'Search tickets':'Search devices'} maxLength={100} value={query}
          placeholder={ticketView?'Search ticket titles or descriptions':'Search name, asset ID, serial or location'}
          onChange={event=>{setQuery(event.target.value);setPage(0);setNotice('')}}/>
        <select aria-label={ticketView?'Ticket status':'Device status'} value={status}
          onChange={event=>{setStatus(event.target.value);setPage(0);setNotice('')}}>
          {ticketView && <option value="active">Open and in progress</option>}
          <option value="all">All statuses</option>
          <Options values={ticketView?ticketStatuses:deviceStatuses}/>
        </select>
      </div>
      {notice && <p role="status" className="arts-assets-message">{notice}</p>}
      {loading && <p role="status" className="arts-assets-message">{ticketView?'Loading tickets…':'Loading devices…'}</p>}
      {error && <p role="alert" className="error">{error} <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
      {data && (data.records.length ? <ul className="arts-assets-list" aria-label={ticketView?'Tickets':'Devices'}>
        {data.records.map(record=>{
          const campusName=campuses.find(item=>item.id===record.campusId)?.name;
          return <li className="arts-asset-row school-it-row" key={record.id}>
            {'title' in record?<TicketRow record={record} campus={campusName} onEdit={()=>setEditor({kind:'ticket',id:record.id,record})}/>
              :<DeviceRow record={record} campus={campusName} onEdit={()=>setEditor({kind:'device',id:record.id,record})}/>}
          </li>;
        })}
      </ul>:<p className="arts-assets-message">{!campuses.length?'Ask School Admin to assign you to a campus.'
        :ticketView?'No tickets match these filters.':'No devices match these filters.'}</p>)}
      <SportsPagination page={page} hasMore={data?.hasMore} onChange={setPage} loading={loading}/></>}
    </section>
    <SchoolItNetworkBackups key={campus?.id??'assigned'} workspaceId={workspaceId} campusId={campus?.id}/>
    <ScienceLabs key={'computer-'+(campus?.id??'assigned')} workspaceId={workspaceId} campusId={campus?.id} computer/>
    <ItPasswordResetQueue workspaceId={workspaceId}/>
    {editor && data && <ItEditor key={editor.id} workspaceId={workspaceId} editor={editor} campuses={data.campuses}
      selectedCampus={campus?.id} onClose={()=>setEditor(undefined)} onSaved={(savedCampus,savedStatus)=>{
        setEditor(undefined);
        setNotice(editor.kind==='ticket'?'Ticket saved.':'Device saved.');
        if (!editor.record) {
          if (campus && savedCampus) setCampus(savedCampus);
          setQuery('');setStatus(savedStatus==='resolved'?'resolved':defaultFilter[view]);setPage(0);
        }
        reload();
      }}/>}
  </section>;
}

function TicketRow({record,campus,onEdit}:{record:ItTicket;campus?:string;onEdit:()=>void}) {
  return <>
    <div className="arts-asset-main">
      <h3>{record.title}</h3>
      <p>{campus} · {record.assigneeName??(record.assigneeId?'Technician unavailable':'Unassigned')}</p>
      <p className="school-it-note">{record.description}</p>
      {record.resolution && <p className="school-it-note"><strong>Resolution</strong> {record.resolution}</p>}
    </div>
    <div className="arts-asset-controls">
      <Badge tone={record.priority==='urgent'||record.priority==='high'?'sand':'neutral'}>{ticketPriorities[record.priority]} priority</Badge>
      <Badge tone={record.status==='resolved'?'sage':'neutral'}>{ticketStatuses[record.status]}</Badge>
      <button type="button" className="button" onClick={onEdit} aria-label={'Edit ticket '+record.title}>Edit</button>
    </div>
  </>;
}

function DeviceRow({record,campus,onEdit}:{record:ItDevice;campus?:string;onEdit:()=>void}) {
  return <>
    <div className="arts-asset-main">
      <h3>{record.name} <small>{record.assetTag}</small></h3>
      <p>{record.deviceType} · {campus} · {record.location}</p>
      {record.serialNumber && <p>Serial {record.serialNumber}</p>}
      {record.warrantyUntil && <p>Warranty ends {dateLabel(record.warrantyUntil,{day:'numeric',month:'short',year:'numeric'})}</p>}
    </div>
    <div className="arts-asset-controls">
      <Badge tone={record.status==='in_service'?'sage':record.status==='retired'?'neutral':'sand'}>{deviceStatuses[record.status]}</Badge>
      <button type="button" className="button" onClick={onEdit} aria-label={'Edit device '+record.name}>Edit</button>
    </div>
  </>;
}

function ItEditor({workspaceId,editor,campuses,selectedCampus,onClose,onSaved}:{
  workspaceId:string;editor:Editor;campuses:ItCampus[];selectedCampus?:string;onClose:()=>void;onSaved:(campus:ItCampus|undefined,status:FormDataEntryValue|null)=>void;
}) {
  const record=editor.record;
  const [campusId,setCampusId]=useState(record?.campusId??selectedCampus??(campuses.length===1?campuses[0].id:''));
  const [status,setStatus]=useState(record?.status??(editor.kind==='ticket'?'open':'in_service'));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const campus=campuses.find(item=>item.id===campusId);
  const title=editor.kind==='ticket'?(record?'Edit ticket':'New ticket'):(record?'Edit device':'Register device');

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...values,workspaceId,id:editor.id,kind:editor.kind,revision:record?.revision})});
      onSaved(campus,values.status??null);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The record could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={title} eyebrow="" className="arts-asset-editor school-it-editor" closeOnBackdrop={!busy}
    onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {record ? <p className="arts-asset-context"><strong>Campus</strong> {campus?.name}</p>
          :<Field label="Campus"><select name="campusId" value={campusId} required onChange={event=>setCampusId(event.target.value)}>
            <option value="">Choose a campus</option>
            {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>}
        {editor.kind==='ticket'?<>
          <Field label="Title"><input name="title" required maxLength={120} defaultValue={editor.record?.title}/></Field>
          <Field label="Issue description"><textarea name="description" required maxLength={1200} rows={3} defaultValue={editor.record?.description}/></Field>
          <div className="arts-asset-fields">
            <Field label="Priority"><select name="priority" defaultValue={editor.record?.priority??'normal'}><Options values={ticketPriorities}/></select></Field>
            <Field label="Status"><select name="status" value={status} onChange={event=>setStatus(event.target.value as ItTicket['status'])}>
              <Options values={ticketStatuses}/>
            </select></Field>
          </div>
          <Field label="Assigned technician"><select key={campusId} name="assigneeId" defaultValue={editor.record?.assigneeId??''}>
            <option value="">Unassigned</option>
            {editor.record?.assigneeId && !campus?.technicians.some(person=>person.id===editor.record?.assigneeId) &&
              <option value={editor.record.assigneeId}>Unavailable technician</option>}
            {campus?.technicians.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
          </select></Field>
          {status==='resolved' && <Field label="Resolution notes"><textarea name="resolution" rows={3} required maxLength={1200}
            defaultValue={editor.record?.resolution??''}/></Field>}
        </>:<>
          <div className="arts-asset-fields">
            <Field label="Asset ID"><input name="assetTag" required maxLength={60} defaultValue={editor.record?.assetTag}/></Field>
            <Field label="Device name"><input name="name" required maxLength={120} defaultValue={editor.record?.name}/></Field>
            <Field label="Device type"><input name="deviceType" required maxLength={80} defaultValue={editor.record?.deviceType}/></Field>
            <Field label="Serial number"><input name="serialNumber" maxLength={100} defaultValue={editor.record?.serialNumber??''}/></Field>
            <Field label="Device location"><input name="location" required maxLength={120} defaultValue={editor.record?.location}/></Field>
            <Field label="Warranty end date"><input type="date" name="warrantyUntil" defaultValue={editor.record?.warrantyUntil??''}/></Field>
          </div>
          <Field label="Status"><select name="status" defaultValue={editor.record?.status??'in_service'}><Options values={deviceStatuses}/></select></Field>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':editor.kind==='ticket'?'Save ticket':'Save device'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
