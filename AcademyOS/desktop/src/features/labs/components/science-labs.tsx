'use client';

import {useState,type FormEvent} from 'react';
import {shiftSchoolDate} from '@/features/academics/lib/academic-timetable';
import {staffLabViews,type LabAction,type LabBooking,type LabEquipment,type LabIssue,type LabPage,type LabPractical,type LabView} from '@/features/labs/lib/science-labs';
import {dateLabel} from '@/shared/lib/dates';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {LabEquipmentPlan,LabPracticalChoice,LabPracticalFields,SessionTitle} from './lab-practicals';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './science-labs.css';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';

const actionCopy:Record<LabAction,[title:string,button:string,success:string]> = {
  request_booking:['Request a lab slot','Send request','Lab slot requested.'],
  cancel_booking:['Cancel lab booking','Cancel booking','Lab booking cancelled.'],
  approve_booking:['Approve lab booking','Approve booking','Lab booking approved.'],
  decline_booking:['Decline lab booking','Decline booking','Lab booking declined.'],
  add_room:['Add a lab','Add lab','Lab added.'],
  add_equipment:['Register equipment','Add equipment','Equipment added.'],
  save_practical:['New practical','Save practical','Practical saved.'],
  restock:['Add stock','Add stock','Stock updated.'],
  issue:['Issue equipment','Issue equipment','Equipment issued.'],
  record_return:['Record a return','Record return','Return recorded and stock updated.'],
};
const statusLabels:Record<LabBooking['status'],string> = {
  pending:'Pending',approved:'Approved',declined:'Declined',cancelled:'Cancelled',
};

type Editor = {id:string;action:LabAction;booking?:LabBooking;equipment?:LabEquipment;issue?:LabIssue;practical?:LabPractical};

export function ScienceLabs({workspaceId,teacher=false,computer=false,campusId}:{
  workspaceId:string;teacher?:boolean;computer?:boolean;campusId?:string;
}) {
  const request=useAcademicRequest();
  const endpoint=computer
    ? teacher?'/api/teacher/computer-labs':'/api/staff/it/computer-labs'
    : teacher?'/api/teacher/labs':'/api/staff/labs';
  const sectionId=computer?teacher?'teacher-computer-labs':'it-computer-labs':teacher?'teacher-lab-bookings':'science-labs';
  const heading=computer?'Computer-lab bookings':teacher?'Lab bookings':'Science labs';
  const [pendingOnly,setPendingOnly]=useState(false);
  const [tab,setTab]=useState<LabView>('bookings');
  const [selectedDate,setDate]=useState('');
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const params=new URLSearchParams({workspaceId,view:pendingOnly?'pending':tab,page:String(page)});
  if (selectedDate && tab==='bookings' && !pendingOnly) params.set('date',selectedDate);
  if (campusId) params.set('campus',campusId);
  if (query && (tab==='equipment'||tab==='practicals')) params.set('q',query);
  const resource=useAcademicResource<LabPage>(endpoint+'?'+params,true);
  const data=resource.data;
  const date=selectedDate || data?.today || '';
  const roomById=new Map(data?.rooms.map(room=>[room.id,room]));
  const campusById=new Map(data?.campuses.map(campus=>[campus.id,campus.name]));
  const roomLabel=(id:string)=>{
    const room=roomById.get(id);
    return room?[room.name,campusById.get(room.campusId)].filter(Boolean).join(' · '):'Lab';
  };

  function open(action:LabAction,details:Omit<Editor,'id'|'action'>={}) {
    const id=(action==='approve_booking'||action==='decline_booking'||action==='cancel_booking'?details.booking?.id:details.issue?.id ?? details.practical?.id)
      ?? crypto.randomUUID();
    setError('');setEditor({id,action,...details});
  }

  function goToDate(value:string) {
    setDate(value);setPage(0);setMessage('');
  }

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    setBusy(true);setError('');setMessage('');
    const form=new FormData(event.currentTarget);
    const fields=Object.fromEntries(form);
    const quantities=form.getAll('kitQuantity');
    const practicalFields=editor.action==='save_practical'?{
      active:fields.availability!=='archived',equipment:form.getAll('kitId').map((id,index)=>({id,quantity:quantities[index]})),
    }:{};
    try {
      await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        ...fields,...practicalFields,workspaceId,id:editor.id,action:editor.action,bookingId:editor.action==='issue'?editor.booking?.id:undefined,
        equipmentId:editor.equipment?.id ?? fields.equipmentId,
      })});
      if (editor.action==='request_booking') goToDate(String(fields.date));
      if (pendingOnly && data?.bookings.length===1 && page>0) setPage(page-1);
      setMessage(actionCopy[editor.action][2]);setEditor(undefined);resource.reload();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The lab change could not be saved.');
    } finally {setBusy(false)}
  }

  const haveRoomForClass=data?.classes.some(schoolClass=>data.rooms.some(room=>room.campusId===schoolClass.campusId));
  const emptyMessage=tab==='equipment'?(query?'No equipment matches that search.':'Register equipment to start tracking stock.')
    :tab==='practicals'?(query?'No practicals match that search.':'Create a practical to reuse its equipment list in bookings.')
    :tab==='issues'?'Issued equipment and returns will appear here.'
    :pendingOnly?'No computer-lab requests are pending.'
    :teacher?'You have no lab bookings for this date.':'No lab bookings for this date.';

  return <section id={sectionId} className="science-labs" aria-labelledby={sectionId+'-title'}>
    <header className="science-lab-heading">
      <div>
        <h2 id={sectionId+'-title'}>{heading}</h2>
        <p>{teacher?'Request a slot for one of your assigned classes.'
          :computer?'Review requests and see what’s booked at your campuses.'
          :'Review practical sessions and track equipment across your assigned campuses.'}</p>
      </div>
      {data && (teacher
        ? haveRoomForClass && <button className="button primary" type="button" onClick={()=>open('request_booking')}>{computer?'Request computer-lab slot':'Request lab slot'}</button>
        : tab==='bookings' && data.campuses.length>0
          ? <button className="button" type="button" onClick={()=>open('add_room')}>{computer?'Add computer lab':'Add lab'}</button>
          : data.rooms.length>0 && (tab==='equipment'
            ? <button className="button primary" type="button" onClick={()=>open('add_equipment')}>Add equipment</button>
            : tab==='practicals' && <button className="button primary" type="button" onClick={()=>open('save_practical')}>New practical</button>))}
    </header>
    {!teacher && computer && <nav className="science-lab-tabs" aria-label="Computer-lab views">
      <button className="button" type="button" aria-pressed={!pendingOnly} onClick={()=>{
        setPendingOnly(false);goToDate('');
      }}>Schedule{data?.computerSummary && ' · '+data.computerSummary.todayBookings+' booked today'}</button>
      <button className="button" type="button" aria-pressed={pendingOnly} onClick={()=>{
        setPendingOnly(true);setPage(0);setMessage('');
      }}>Pending requests{data?.computerSummary && ' · '+data.computerSummary.pending}</button>
    </nav>}
    {!teacher && !computer && <nav className="science-lab-tabs" aria-label="Science labs views">
      {(Object.keys(staffLabViews) as LabView[]).map(view=><button key={view} type="button" className="button" aria-pressed={tab===view}
        onClick={()=>{if (view!==tab) {setTab(view);setPage(0);setMessage('');setQuery('')}}}>{staffLabViews[view]}</button>)}
    </nav>}
    <AppToast message={message||undefined}/>
    {resource.error && <AppError message={resource.error} onRetry={resource.reload}/>}
    {resource.loading && !data && <AppLoading label="Loading lab records…" variant="skeleton"/>}
    {data && <>
      {!teacher && !data.campuses.length && <p className="science-lab-message">Ask your School Admin to assign you to a campus to manage its labs.</p>}
      {!teacher && data.campuses.length>0 && !data.rooms.length && <p className="science-lab-message">Add a lab so teachers at its campus can request a slot.</p>}
      {teacher && !haveRoomForClass && <p className="science-lab-message">{data.classes.length
        ? 'Your assigned classes don’t have a lab available at their campus yet.'
        : 'To request a lab, you need a class assignment with a campus.'}</p>}
      {!teacher && tab==='bookings' && data.rooms.length>0 && <details className="science-lab-rooms">
        <summary>Labs at your campuses ({data.rooms.length})</summary>
        <ul>{data.rooms.map(room=><li key={room.id}>{roomLabel(room.id)}</li>)}</ul>
      </details>}
      {tab==='bookings' && !pendingOnly && <div className="science-lab-toolbar">
        <button type="button" className="button" aria-label="Previous day" data-direction="previous" onClick={()=>goToDate(shiftSchoolDate(date,-1))}><Icon name="chevron" size={16}/></button>
        <label className="science-lab-date"><span>Schedule date</span><input type="date" value={date} onChange={event=>goToDate(event.target.value)}/></label>
        <button type="button" className="button" aria-label="Next day" onClick={()=>goToDate(shiftSchoolDate(date,1))}><Icon name="chevron" size={16}/></button>
        {date!==data.today && <button type="button" className="text-button" onClick={()=>goToDate(data.today)}>Today</button>}
      </div>}
      {(tab==='equipment'||tab==='practicals') && data.rooms.length>0 && <LabSearch key={tab} practicals={tab==='practicals'}
        search={query} onSearch={value=>{setPage(0);setQuery(value)}}/>}
      <ul className="science-lab-records" aria-label={tab==='bookings'?'Lab bookings':staffLabViews[tab]}>
        {tab==='bookings' && data.bookings.map(booking=><li className="science-lab-row" key={booking.id}>
          <div className="science-lab-time"><strong>{booking.startsAt}</strong><span>{booking.endsAt}</span></div>
          <div className="science-lab-record">
            <h3>{booking.title}</h3>
            {pendingOnly && <p><time dateTime={booking.date}>{dateLabel(booking.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}</time></p>}
            <p>{booking.className} · {roomById.has(booking.roomId)?roomLabel(booking.roomId):booking.roomName}{!teacher && ' · '+booking.teacherName}</p>
            {booking.declineReason && <p>{booking.declineReason}</p>}
            {booking.practical && <details className="science-lab-booking-plan">
              <summary>Equipment plan</summary>
              {booking.practical.syllabus && <p>{booking.practical.syllabus}</p>}
              <LabEquipmentPlan equipment={booking.practical.equipment} stock={!teacher}/>
            </details>}
          </div>
          <div className="science-lab-controls">
            <Badge tone={booking.status==='approved'?'sage':computer && booking.status==='pending'?'sand':'neutral'}>{statusLabels[booking.status]}</Badge>
            {teacher && booking.date>=data.today && booking.canCancel &&
              <button type="button" className="text-button" onClick={()=>open('cancel_booking',{booking})}>Cancel booking</button>}
            {!teacher && booking.status==='pending' && <>
              <button type="button" className="text-button" onClick={()=>open('decline_booking',{booking})}>Decline</button>
              {booking.date>=data.today && <button type="button" className="button" onClick={()=>open('approve_booking',{booking})}>Approve</button>}
            </>}
            {!teacher && !computer && booking.status==='approved' && <button type="button" className="button" onClick={()=>open('issue',{booking})}>Issue equipment</button>}
          </div>
        </li>)}
        {tab==='equipment' && data.equipment.map(equipment=><li className="science-lab-row" key={equipment.id}>
          <div className="science-lab-record"><h3>{equipment.name}</h3><p>{equipment.code} · {roomLabel(equipment.roomId)}</p></div>
          <div className="science-lab-controls">
            <span className="science-lab-count">{equipment.available} of {equipment.quantity} available</span>
            {equipment.quantity<=equipment.minimum && <Badge tone="sand">Low stock</Badge>}
            <button className="button" type="button" onClick={()=>open('restock',{equipment})}>Add stock</button>
          </div>
        </li>)}
        {tab==='practicals' && data.practicals.map(practical=><li className="science-lab-row" key={practical.id}>
          <div className="science-lab-record">
            <h3>{practical.title}</h3>
            <p>{[roomLabel(practical.roomId),practical.grade || 'All grades',practical.syllabus].filter(Boolean).join(' · ')}</p>
            <details className="science-lab-booking-plan">
              <summary>Equipment plan</summary><LabEquipmentPlan equipment={practical.equipment}/>
            </details>
          </div>
          <div className="science-lab-controls">
            {!practical.active && <Badge tone="neutral">Archived</Badge>}
            <button className="button" type="button" onClick={()=>open('save_practical',{practical})}>Edit practical</button>
          </div>
        </li>)}
        {tab==='issues' && data.issues.map(issue=><li className="science-lab-row" key={issue.id}>
          <div className="science-lab-record">
            <h3>{issue.equipmentName} <span className="science-lab-count">× {issue.quantity}</span></h3>
            <p>{issue.bookingTitle} · {issue.className} · {roomLabel(issue.roomId)}</p>
            <p>Issued {dateLabel(issue.issuedOn)}{issue.returnedOn && ' · Returned '+dateLabel(issue.returnedOn)}</p>
            {!!issue.damaged && <p>{issue.damaged} damaged · {issue.damageNote}</p>}
          </div>
          <div className="science-lab-controls">{issue.returnedOn?<Badge tone="neutral">Returned</Badge>
            :<button className="button" type="button" onClick={()=>open('record_return',{issue})}>Record return</button>}</div>
        </li>)}
      </ul>
      {!data[tab].length && !resource.error && <p className="science-lab-empty">{emptyMessage}</p>}
      {(data.hasMore||page>0) && <div className="science-lab-pagination">
        <button type="button" className="button" disabled={page===0||resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button type="button" className="button" disabled={!data.hasMore||resource.loading} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
    </>}
    {editor && data && <LabEditor key={editor.id+editor.action} editor={editor} data={data} date={date} endpoint={endpoint} workspaceId={workspaceId}
      computer={computer}
      busy={busy} error={error} onSave={save} onClose={()=>{if (!busy) setEditor(undefined)}}/>}
  </section>;
}

function LabSearch({search,onSearch,practicals=false}:{search:string;onSearch:(value:string)=>void;practicals?:boolean}) {
  return <form className="science-lab-toolbar science-lab-search" onSubmit={event=>{
    event.preventDefault();
    onSearch(String(new FormData(event.currentTarget).get('q') ?? '').trim());
  }}>
    <input type="search" name="q" defaultValue={search} aria-label={practicals?'Search practicals':'Search equipment'} placeholder={practicals?'Title or syllabus reference':'Equipment name or code'} maxLength={100}/>
    <button type="submit" className="button">Search</button>
  </form>;
}

function LabEditor({editor,data,date,endpoint,workspaceId,computer,busy,error,onSave,onClose}:{
  editor:Editor;data:LabPage;date:string;endpoint:string;workspaceId:string;computer:boolean;busy:boolean;error:string;
  onSave:(event:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;
}) {
  const {action,booking,equipment,issue,practical}=editor;
  const classes=data.classes.filter(schoolClass=>data.rooms.some(room=>room.campusId===schoolClass.campusId));
  const [classId,setClassId]=useState(classes.length===1?classes[0].id:'');
  const [roomId,setRoomId]=useState('');
  const [title,setTitle]=useState('');
  const [damaged,setDamaged]=useState('0');
  const [equipmentSearch,setEquipmentSearch]=useState('');
  const [equipmentPage,setEquipmentPage]=useState(0);
  const stock=useAcademicResource<LabPage>(action==='issue' && booking ? endpoint+'?'+new URLSearchParams({
    workspaceId,view:'equipment',room:booking.roomId,q:equipmentSearch,page:String(equipmentPage),
  }):undefined,true);
  const [equipmentId,setEquipmentId]=useState('');
  const selectedEquipment=stock.data?.equipment.find(item=>item.id===equipmentId);
  const requirement=booking?.practical?.equipment.find(item=>item.id===equipmentId);
  const suggestedAmount=requirement && selectedEquipment?
    Math.min(selectedEquipment.available,requirement.quantity-(requirement.issued ?? 0)):0;
  const maxDate=shiftSchoolDate(data.today,90);
  const bookingDate=date>=data.today && date<=maxDate?date:data.today;
  const editorTitle=computer && action==='add_room'?'Add a computer lab'
    :computer && action==='request_booking'?'Request a computer-lab slot'
    :practical?'Edit practical':actionCopy[action][0];
  return <Modal title={editorTitle} eyebrow="" onClose={onClose} closeOnBackdrop={!busy} className="science-lab-dialog">
    <div className="modal-body">
      {booking && <p className="science-lab-context"><strong>{booking.title}</strong> · {booking.className} · {booking.roomName} · {dateLabel(booking.date)} · {booking.startsAt}–{booking.endsAt}</p>}
      {equipment && <p className="science-lab-context"><strong>{equipment.name}</strong> · {equipment.quantity} in stock</p>}
      {issue && <p className="science-lab-context"><strong>{issue.equipmentName}</strong> · {issue.quantity} issued</p>}
      {action==='issue' && booking?.practical && <LabEquipmentPlan equipment={booking.practical.equipment} stock/>}
      {action==='issue' && <LabSearch search={equipmentSearch} onSearch={value=>{setEquipmentId('');setEquipmentPage(0);setEquipmentSearch(value)}}/>}
      <form onSubmit={onSave}>
        <fieldset className="science-lab-fields" disabled={busy}>
          {action==='request_booking' && <>
            <Field label="Class"><select name="classId" value={classId} onChange={event=>{setClassId(event.target.value);setRoomId('')}} required>
              <option value="">Select a class</option>
              {classes.map(schoolClass=><option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
            </select></Field>
            <Field label="Lab"><select name="roomId" value={roomId} onChange={event=>setRoomId(event.target.value)} required disabled={!classId}>
              <option value="">Select a lab</option>
              {data.rooms.filter(room=>room.campusId===classes.find(schoolClass=>schoolClass.id===classId)?.campusId)
                .map(room=><option key={room.id} value={room.id}>{room.name}</option>)}
            </select></Field>
            {!computer && roomId ? <LabPracticalChoice key={classId+':'+roomId} endpoint={endpoint} workspaceId={workspaceId} roomId={roomId} classId={classId}
              title={title} setTitle={setTitle}/> : <SessionTitle title={title} setTitle={setTitle}
                placeholder={computer?'e.g. Spreadsheet practice':undefined}/>}
            <Field label="Date"><input type="date" name="date" defaultValue={bookingDate} min={data.today} max={maxDate} required/></Field>
            <div className="science-lab-field-row">
              <Field label="Start time"><input type="time" name="startsAt" required/></Field>
              <Field label="End time"><input type="time" name="endsAt" required/></Field>
            </div>
          </>}
          {action==='save_practical' && <LabPracticalFields data={data} practical={practical} endpoint={endpoint} workspaceId={workspaceId}/>}
          {action==='add_room' && <>
            <Field label="Lab name"><input name="name" maxLength={80} required placeholder={computer?'e.g. Computer lab 1':'e.g. Physics lab'}/></Field>
            <Field label="Campus"><select name="campusId" required defaultValue={data.campuses.length===1?data.campuses[0].id:''}>
              <option value="">Select a campus</option>{data.campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.name}</option>)}
            </select></Field>
          </>}
          {action==='add_equipment' && <>
            <Field label="Equipment name"><input name="name" maxLength={100} required placeholder="e.g. Hand lens"/></Field>
            <Field label="Equipment code"><input name="code" maxLength={48} required/></Field>
            <Field label="Lab"><select name="roomId" required defaultValue={data.rooms.length===1?data.rooms[0].id:''}>
              <option value="">Select a lab</option>{data.rooms.map(room=><option key={room.id} value={room.id}>
                {room.name} · {data.campuses.find(campus=>campus.id===room.campusId)?.name}
              </option>)}
            </select></Field>
            <div className="science-lab-field-row">
              <Field label="Starting quantity"><input name="quantity" type="number" min="0" max="100000" step="1" required/></Field>
              <Field label="Low-stock threshold"><input name="minimum" type="number" min="0" max="100000" step="1" defaultValue="0" required/></Field>
            </div>
          </>}
          {action==='decline_booking' && <Field label="Reason for declining"><input name="reason" maxLength={240} required/></Field>}
          {action==='restock' && <Field label="Quantity to add"><input name="quantity" type="number" min="1" max={100000-(equipment?.quantity ?? 0)} step="1" required/></Field>}
          {action==='issue' && <>
            {stock.loading && <AppLoading label="Loading equipment…"/>}
            {stock.error && <p role="alert" className="error">{stock.error} <button className="text-button" type="button" onClick={stock.reload}>Retry</button></p>}
            {stock.data && <>
              {stock.data.equipment.length>0 ? <Field label="Equipment"><select name="equipmentId" required value={equipmentId} onChange={event=>setEquipmentId(event.target.value)}>
                <option value="">Select equipment</option>{stock.data.equipment.map(item=><option key={item.id} value={item.id}>
                  {item.name} · {item.code} · {item.available} available
                </option>)}
              </select></Field> : <p>No available equipment matches this search.</p>}
              {(equipmentPage>0||stock.data.hasMore) && <div className="science-lab-pagination">
                <button type="button" className="button" disabled={equipmentPage===0||stock.loading} onClick={()=>{setEquipmentId('');setEquipmentPage(equipmentPage-1)}}>Previous</button>
                <span>Page {equipmentPage+1}</span>
                <button type="button" className="button" disabled={!stock.data.hasMore||stock.loading} onClick={()=>{setEquipmentId('');setEquipmentPage(equipmentPage+1)}}>Next</button>
              </div>}
            </>}
            {selectedEquipment && <Field label="Quantity to issue"><input key={selectedEquipment.id} name="quantity" type="number" min="1" max={selectedEquipment.available} step="1" defaultValue={suggestedAmount>0?suggestedAmount:undefined} required/></Field>}
          </>}
          {action==='record_return' && <>
            <p>Close this issue when all equipment is accounted for. Damaged units are removed from stock.</p>
            <Field label="Damaged units"><input name="damaged" type="number" min="0" max={issue?.quantity} step="1" value={damaged} onChange={event=>setDamaged(event.target.value)} required/></Field>
            {Number(damaged)>0 && <Field label="Damage details"><input name="damageNote" maxLength={240} required/></Field>}
          </>}
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="science-lab-form-actions">
          <button type="button" className="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || (action==='issue' && !selectedEquipment)}
            >{busy?'Saving…':actionCopy[action][1]}</button>
        </div>
      </form>
    </div>
  </Modal>;
}
