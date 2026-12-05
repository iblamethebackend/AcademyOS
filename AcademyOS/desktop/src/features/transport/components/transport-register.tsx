'use client';

import {useState,type FormEvent} from 'react';
import {useDebouncedValue} from '@/shared/hooks/use-debounced-value';
import {
  stopLimit,transportViews,vehicleDates,vehicleTypes,type TransportDriver,type TransportOptions,
  type TransportExpiry,type TransportPage,type TransportRecord,type TransportRoute,type TransportStop,type TransportVehicle,type TransportView,
} from '@/features/transport/lib/transport';
import type {TransportCampus} from '@/features/transport/lib/transport';
import {dateLabel} from '@/shared/lib/dates';
import {TransportAllocations} from './transport-allocations';
import {TransportCompliance} from './transport-compliance';
import {TransportTrips} from './transport-trips';
import {Pagination} from '@/shared/ui/pagination';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './transport-register.css';

const endpoint='/api/staff/transport';
const names={vehicles:'vehicle',drivers:'driver',routes:'route'} as const;
const registerTabs={...transportViews,compliance:'Compliance'} as const;
type RegisterTab=keyof typeof registerTabs;
const headings={vehicles:'Vehicle register',drivers:'Driver register',routes:'Routes & stops'} as const;
const searchLabels={vehicles:'Registration number',drivers:'Driver name',routes:'Route name or code'} as const;
const emptyStop=():TransportStop=>({id:crypto.randomUUID(),name:'',landmark:'',pickup:'',dropoff:''});
const formatDate=(date:string)=>dateLabel(date)+' '+date.slice(0,4);

function transportUrl(workspaceId:string,view:TransportView|'options',campus:string,page=0,query='') {
  return endpoint+'?'+new URLSearchParams({workspaceId,view,page:String(page),q:query,...(campus?{campus}:{})});
}

export function TransportRegister({workspaceId}:{workspaceId:string}) {
  const [view,setView]=useState<RegisterTab>('vehicles');
  const [campus,setCampus]=useState('');
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState('');
  const search=useDebouncedValue(query.trim());
  const [editor,setEditor]=useState<{id:string;record?:TransportRecord}>();
  const [allocationRoute,setAllocationRoute]=useState<TransportRoute>();
  const [tripRoute,setTripRoute]=useState<TransportRoute>();
  const [message,setMessage]=useState('');
  const [complianceRefresh,setComplianceRefresh]=useState(0);
  const resource=useAcademicResource<TransportPage>(
    view==='compliance'?undefined:transportUrl(workspaceId,view,campus,page,search),true,
  );
  const {data}=resource;

  function selectView(next:RegisterTab) {
    setView(next);setQuery('');setPage(0);setMessage('');
  }

  function openRegister(record:TransportExpiry) {
    selectView(record.register);
    setCampus(record.campusId);
    setQuery(record.label);
    document.getElementById('transport-tab-'+record.register)?.focus();
  }

  return <section id="transport-register" className="arts-assets transport-register" aria-labelledby="transport-register-title">
    <header className="arts-assets-heading">
      <div><h2 id="transport-register-title">Fleet and routes</h2><p>Manage the fleet, drivers, and scheduled stops at your campuses.</p></div>
      {view!=='compliance'&&!!data?.campuses.length&&<button type="button" className="button primary"
        onClick={()=>setEditor({id:crypto.randomUUID()})}>Add {names[view]}</button>}
    </header>
    <nav className="arts-assets-tabs" aria-label="Transport registers">
      {(Object.keys(registerTabs) as RegisterTab[]).map(option=><button key={option} id={'transport-tab-'+option}
        type="button" className="button" aria-pressed={view===option} onClick={()=>selectView(option)}>{registerTabs[option]}</button>)}
    </nav>
    <TransportCompliance key={workspaceId} workspaceId={workspaceId} active={view==='compliance'} refresh={complianceRefresh}
      onReview={()=>{selectView('compliance');document.getElementById('transport-tab-compliance')?.focus()}}
      onOpenRegister={openRegister}/>
    {view!=='compliance'&&<>
    <div className="arts-assets-filters">
      <input type="search" aria-label={'Search '+transportViews[view]} placeholder={searchLabels[view]} maxLength={100}
        value={query} onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
      {!!data?.campuses.length&&<select value={campus} aria-label="Transport campus" onChange={event=>{setCampus(event.target.value);setPage(0)}}>
        <option value="">All assigned campuses</option>{data.campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
      </select>}
    </div>
    {message&&<p className="arts-assets-message" role="status">{message}</p>}
    {resource.error&&<p className="error" role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={resource.reload}>Retry</button></p>}
    {resource.loading&&!data&&<p className="arts-assets-message" role="status">Loading {headings[view].toLowerCase()}…</p>}
    {data&&data.records.length>0&&<ul className="arts-assets-list" aria-label={headings[view]}>
      {data.records.map(record=><li key={record.id} className="arts-asset-row transport-record">
        <TransportRecordDetails record={record} campus={data.campuses.find(c=>c.id===record.campusId)?.name}/>
        <div className="arts-asset-controls">
          <Badge tone={record.active?'sage':'neutral'}>{record.active?'Active':'Inactive'}</Badge>
          {'stops' in record&&<button type="button" className="button" onClick={()=>setTripRoute(record)}>Route trips</button>}
          {'stops' in record&&<button type="button" className="button" onClick={()=>setAllocationRoute(record)}>Manage students</button>}
          <button type="button" className="button" onClick={()=>setEditor({id:record.id,record})}>Edit {names[view]}</button>
        </div>
      </li>)}
    </ul>}
    {data&&!data.records.length&&<p className="arts-assets-message">{!data.campuses.length?'Ask your School Admin to assign you to a campus.'
      :search?'No records match your search.':'No '+transportViews[view].toLowerCase()+' registered at these campuses.'}</p>}
    <Pagination page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
    {tripRoute&&<TransportTrips workspaceId={workspaceId} route={tripRoute} onClose={()=>setTripRoute(undefined)}/>}
    {allocationRoute&&<TransportAllocations workspaceId={workspaceId} route={allocationRoute} onClose={()=>setAllocationRoute(undefined)}/>}
    {editor&&data&&<TransportEditor key={editor.id} workspaceId={workspaceId} view={view} campuses={data.campuses}
      id={editor.id} record={editor.record} campusFilter={campus} onClose={()=>{setEditor(undefined);resource.reload()}}
      onSaved={savedCampus=>{
        setMessage(view==='routes'?'Route and stops saved.':(view==='vehicles'?'Vehicle':'Driver')+' saved.');
        if(view!=='routes')setComplianceRefresh(value=>value+1);
        if(campus&&savedCampus!==campus)setCampus(savedCampus);
        setPage(0);setQuery('');setEditor(undefined);resource.reload();
      }}/>}
    </>}
  </section>;
}

function TransportRecordDetails({record,campus}:{record:TransportRecord;campus?:string}) {
  if('registration' in record) {
    const dates=(Object.keys(vehicleDates) as (keyof typeof vehicleDates)[]).filter(key=>record[key]);
    return <div className="arts-asset-main">
      <h3>{record.registration}</h3><p>{campus} · {vehicleTypes[record.type]} · {record.capacity} seats</p>
      {record.gpsReference&&<p>GPS device {record.gpsReference}</p>}
      {dates.length>0&&<details className="transport-details"><summary>Document dates</summary><ul>
        {dates.map(key=><li key={key}>{vehicleDates[key]} · {formatDate(record[key]!)}</li>)}
      </ul></details>}
    </div>;
  }
  if('licence' in record) return <div className="arts-asset-main">
    <h3>{record.name}</h3><p>{campus} · Licence {record.licence}</p>
    {record.phone&&<p>{record.phone}</p>}
    {record.licenceUntil&&<p>Licence expiry {formatDate(record.licenceUntil)}</p>}
    {record.verificationOn&&<p>Police verification {formatDate(record.verificationOn)}</p>}
  </div>;

  return <div className="arts-asset-main">
    <h3>{record.name} <small>{record.code}</small></h3><p>{campus} · {record.stops.length} {record.stops.length===1?'stop':'stops'}</p>
    <p>{record.vehicleLabel??'Vehicle unassigned'} · {record.driverLabel??'Driver unassigned'}</p>
    <details className="transport-details"><summary>View stops</summary><ol>
      {record.stops.map(stop=><li key={stop.id}><strong>{stop.name}</strong>{stop.landmark&&<> · {stop.landmark}</>}
        <span>{stop.pickup&&<>Pickup {stop.pickup}</>}{stop.pickup&&stop.dropoff&&' · '}{stop.dropoff&&<>Drop-off {stop.dropoff}</>}</span>
      </li>)}
    </ol></details>
  </div>;
}

function TransportEditor({workspaceId,view,campuses,id,record,campusFilter,onClose,onSaved}:{
  workspaceId:string;view:TransportView;campuses:TransportCampus[];id:string;record?:TransportRecord;campusFilter:string;
  onClose:()=>void;onSaved:(campus:string)=>void;
}) {
  const request=useAcademicRequest();
  const vehicle=record&&'registration' in record?record:undefined;
  const driver=record&&'licence' in record?record:undefined;
  const route=record&&'stops' in record?record:undefined;
  const [campus,setCampus]=useState(record?.campusId??(campusFilter||(campuses.length===1?campuses[0].id:'')));
  const [stops,setStops]=useState<TransportStop[]>(()=>route?.stops??(view==='routes'?[emptyStop()]:[]));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const editorTitle=(record?'Edit ':'Add ')+names[view];
  const options=useAcademicResource<TransportOptions>(view==='routes'&&campus?transportUrl(workspaceId,'options',campus):undefined,true);

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const payload={
      ...values,id,workspaceId,campusId:campus,kind:view,revision:record?.revision,active:values.active==='true',
      ...(view==='vehicles'?{capacity:Number(values.capacity)}:{}),...(view==='routes'?{stops}:{}),
    };
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      onSaved(campus);
    } catch(caught) {setError(caught instanceof Error?caught.message:'Could not save this Transport record.')}
    finally {setBusy(false)}
  }

  return <Modal title={editorTitle} eyebrow="" className="arts-asset-editor transport-editor" closeOnBackdrop={!busy}
    onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        {record?<p className="arts-asset-context">{campuses.find(option=>option.id===campus)?.name}</p>
          :<Field label="Campus"><select value={campus} required onChange={event=>setCampus(event.target.value)}>
            <option value="">Choose a campus</option>{campuses.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
          </select></Field>}
        {view==='vehicles'&&<VehicleFields vehicle={vehicle}/>}
        {view==='drivers'&&<DriverFields driver={driver}/>}
        {view==='routes'&&<>
          <Field label="Route name"><input name="name" required maxLength={100} defaultValue={route?.name}/></Field>
          <Field label="Route code"><input name="code" required maxLength={32} defaultValue={route?.code} placeholder="e.g. R-01"/></Field>
          {options.loading&&<p role="status" className="arts-asset-context">Loading campus vehicles and drivers…</p>}
          {options.error&&<p role="alert" className="error">{options.error}{' '}
            <button type="button" className="text-button" onClick={options.reload}>Retry</button></p>}
          {options.data&&<div className="arts-asset-fields">
            <AssignmentField key={campus+'-vehicle'} name="vehicleId" label="Vehicle" items={options.data.vehicles} selected={route?.vehicleId}/>
            <AssignmentField key={campus+'-driver'} name="driverId" label="Driver" items={options.data.drivers} selected={route?.driverId}/>
          </div>}
          <RouteStops stops={stops} onChange={setStops}/>
        </>}
        <Field label="Status"><select name="active" defaultValue={String(record?.active??true)}>
          <option value="true">Active</option><option value="false">Inactive</option>
        </select></Field>
      </fieldset>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="arts-asset-form-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy||(view==='routes'&&!!campus&&!options.data)}>
          {busy?'Saving…':'Save '+names[view]}
        </button>
      </div>
    </form>
  </Modal>;
}

function VehicleFields({vehicle}:{vehicle?:TransportVehicle}) {
  return <>
    <Field label="Registration"><input name="registration" required maxLength={32} defaultValue={vehicle?.registration}/></Field>
    <div className="arts-asset-fields">
      <Field label="Vehicle type"><select name="type" defaultValue={vehicle?.type??'bus'}>
        {Object.entries(vehicleTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></Field>
      <Field label="Seat capacity"><input name="capacity" type="number" min={1} max={1000} step={1} required defaultValue={vehicle?.capacity}/></Field>
    </div>
    <Field label="GPS device ID (optional)"><input name="gpsReference" maxLength={80} defaultValue={vehicle?.gpsReference}/></Field>
    <details className="transport-details" open={vehicle&&Object.keys(vehicleDates).some(key=>vehicle[key as keyof typeof vehicleDates])||undefined}>
      <summary>Document dates (optional)</summary>
      <div className="transport-document-fields">
        {Object.entries(vehicleDates).map(([key,label])=><Field key={key} label={label}>
          <input type="date" name={key} defaultValue={vehicle?.[key as keyof typeof vehicleDates]??''}/>
        </Field>)}
      </div>
    </details>
  </>;
}

function DriverFields({driver}:{driver?:TransportDriver}) {
  return <>
    <Field label="Driver name"><input name="name" required maxLength={100} defaultValue={driver?.name}/></Field>
    <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={32} defaultValue={driver?.phone}/></Field>
    <Field label="Licence number"><input name="licence" required maxLength={48} defaultValue={driver?.licence}/></Field>
    <Field label="Licence expiry (optional)"><input name="licenceUntil" type="date" defaultValue={driver?.licenceUntil??''}/></Field>
    <Field label="Police verification date (optional)"><input name="verificationOn" type="date" defaultValue={driver?.verificationOn??''}/></Field>
  </>;
}

function AssignmentField({name,label,items,selected}:{
  name:string;label:string;items:TransportOptions['vehicles'];selected?:string|null;
}) {
  return <Field label={label}><select name={name} defaultValue={selected??''}>
    <option value="">Unassigned</option>
    {items.filter(item=>item.active||item.id===selected).map(item=><option key={item.id} value={item.id}>
      {item.label}{item.active?'':' (inactive)'}
    </option>)}
  </select></Field>;
}

function RouteStops({stops,onChange}:{stops:TransportStop[];onChange:(stops:TransportStop[])=>void}) {
  function update(id:string,field:keyof Omit<TransportStop,'id'>,value:string) {
    onChange(stops.map(stop=>stop.id===id?{...stop,[field]:value}:stop));
  }
  function move(index:number,step:number) {
    const ordered=[...stops];
    [ordered[index],ordered[index+step]]=[ordered[index+step],ordered[index]];
    onChange(ordered);
  }
  return <div className="transport-stop-list">
    <h3>Stops in route order</h3>
    <p className="arts-asset-context">Enter a pickup or drop-off time for each stop. Times use your school’s local time.</p>
    {stops.map((stop,index)=><fieldset className="transport-stop" key={stop.id}>
      <legend>Stop {index+1}</legend>
      <Field label="Stop name"><input required maxLength={100} value={stop.name} onChange={event=>update(stop.id,'name',event.target.value)}/></Field>
      <Field label="Landmark (optional)"><input maxLength={180} value={stop.landmark} onChange={event=>update(stop.id,'landmark',event.target.value)}/></Field>
      <div className="arts-asset-fields">
        <Field label="Pickup"><input type="time" required={!stop.dropoff} value={stop.pickup} onChange={event=>update(stop.id,'pickup',event.target.value)}/></Field>
        <Field label="Drop-off"><input type="time" required={!stop.pickup} value={stop.dropoff} onChange={event=>update(stop.id,'dropoff',event.target.value)}/></Field>
      </div>
      <div className="arts-asset-controls">
        <button type="button" className="text-button" aria-label={'Move stop '+(index+1)+' up'} disabled={index===0} onClick={()=>move(index,-1)}>Move up</button>
        <button type="button" className="text-button" aria-label={'Move stop '+(index+1)+' down'} disabled={index===stops.length-1} onClick={()=>move(index,1)}>Move down</button>
        <button type="button" className="text-button" aria-label={'Remove stop '+(index+1)} disabled={stops.length===1}
          onClick={()=>onChange(stops.filter(item=>item.id!==stop.id))}>Remove</button>
      </div>
    </fieldset>)}
    <button type="button" className="button" disabled={stops.length>=stopLimit} onClick={()=>onChange([...stops,emptyStop()])}>Add stop</button>
  </div>;
}
