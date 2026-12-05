'use client';

import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {approvalRequestStatuses,customStatuses,customToolKeys,inventoryConditions,loanRecipients,maxStockQuantity,type CustomBooking,type CustomDepartmentSnapshot,type CustomRecord,type CustomRecordTool,type CustomTool,type PipelineStage,type TicketAssignee} from '@/features/custom-department/lib/custom-department';
import {ticketPriorities,type ItTicket} from '@/features/it/lib/school-it';
import {BookingAgenda,BookingEditor,type BookingEditorState} from './custom-department-bookings';
import {ComplianceEditor,ComplianceHistoryDialog,ComplianceRecordSummary,type ComplianceEditorState} from './custom-department-compliance';
import {CreateGroupDialog,GroupRosterDialog} from './custom-department-roster';
import {CustomDepartmentRequestApprovals} from './custom-department-request-approvals';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './custom-department-workspace.css';

const endpoint='/api/staff/custom-department';
const itemNames={register:'record',requests:'request',inventory:'item',loans:'loan',bookings:'booking',pipeline:'case',approvals:'request',tickets:'ticket',compliance:'compliance item',roster:'group'} as const;
const dateLabel=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'});
type Campus=CustomDepartmentSnapshot['campuses'][number];
type Editor={id:string;record?:CustomRecord;campus:Campus;label:string}&(
  {tool:Exclude<CustomRecordTool,'tickets'>;stages?:never;assignees?:never}|
  {tool:'pipeline';stages:PipelineStage[];assignees?:never}|
  {tool:'tickets';stages?:never;assignees:TicketAssignee[]}
);
type GroupEditor={id:string;campus:Campus;title?:string};
type Movement={id:string;action:'issue'|'return';record:CustomRecord;campus:Campus;today:string};

export function CustomDepartmentWorkspace({workspaceId}:{workspaceId:string}){
  const [campus,setCampus]=useState('');
  const [tool,setTool]=useState<CustomTool>();
  const [input,setInput]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [movement,setMovement]=useState<Movement>();
  const [bookingEditor,setBookingEditor]=useState<BookingEditorState>();
  const [complianceEditor,setComplianceEditor]=useState<ComplianceEditorState>();
  const [groupEditor,setGroupEditor]=useState<GroupEditor>();
  const [notice,setNotice]=useState('');
  const [lastCampuses,setLastCampuses]=useState<Campus[]>([]);
  const returnFocus=useRef<HTMLButtonElement|null>(null);

  const params=new URLSearchParams({workspaceId,page:String(page)});
  if(campus)params.set('campus',campus);
  if(tool)params.set('tool',tool);
  if(query)params.set('query',query);
  const {data,loading,error,reload}=useAcademicResource<CustomDepartmentSnapshot>(endpoint+'?'+params,true);
  const campuses=data?.campuses??(loading?lastCampuses:[]);
  const campusId=data?.campusId??(campus||campuses[0]?.id);
  const selected=campuses.find(item=>item.id===campusId);
  const canEdit=Boolean(data&&selected&&!loading&&!error);
  const itemWord=data?itemNames[data.tool]:'record';
  const enabledTools=customToolKeys.filter(key=>data?.tools[key]);
  const stageNames=new Map(data?.pipelineStages?.map(stage=>[stage.id,stage.name]));

  useEffect(()=>{if(data)setLastCampuses(data.campuses)},[data]);

  function open(button:HTMLButtonElement,record?:CustomRecord){
    if(!selected||!data||data.tool==='loans'||data.tool==='bookings'||data.tool==='approvals'||data.tool==='compliance'||data.tool==='roster'||!canEdit)return;
    returnFocus.current=button;
    setNotice('');
    const context={id:record?.id??crypto.randomUUID(),record,campus:selected,label:data.tools[data.tool]??''};
    if(data.tool==='pipeline'){
      if(data.pipelineStages?.length)setEditor({...context,tool:data.tool,stages:data.pipelineStages});
    }else if(data.tool==='tickets'){
      setEditor({...context,tool:data.tool,assignees:data.ticketAssignees??[]});
    }else setEditor({...context,tool:data.tool});
  }

  function openMovement(button:HTMLButtonElement,action:Movement['action'],record:CustomRecord){
    if(!selected||!data?.today||!data.tools.loans||!canEdit)return;
    returnFocus.current=button;
    setNotice('');
    setMovement({id:action==='issue'?crypto.randomUUID():record.id,action,record,campus:selected,today:data.today});
  }

  function openBooking(button:HTMLButtonElement,booking?:CustomBooking){
    if(!selected||!data?.today||!data.calendar||!canEdit)return;
    returnFocus.current=button;
    setNotice('');
    setBookingEditor({id:booking?.id??crypto.randomUUID(),campus:selected,today:data.today,
      resources:data.calendar.resources,booking});
  }

  function openCompliance(button:HTMLButtonElement,action:ComplianceEditorState['action'],record?:CustomRecord){
    if(!selected||!data?.today||!canEdit)return;
    returnFocus.current=button;
    setNotice('');
    setComplianceEditor({id:record?.id??crypto.randomUUID(),record,campus:selected,today:data.today,action,
      eventId:action==='record'?crypto.randomUUID():undefined});
  }

  function openGroup(button:HTMLButtonElement,record?:CustomRecord){
    if(!selected||!canEdit)return;
    returnFocus.current=button;
    setNotice('');
    setGroupEditor({id:record?.id??crypto.randomUUID(),campus:selected,title:record?.title});
  }

  function switchCampus(value:string){
    setCampus(value);setPage(0);setNotice('');
  }

  function switchTool(value:CustomTool|undefined){
    setTool(value);setInput('');setQuery('');setPage(0);setNotice('');
  }

  return <div id="custom-department" className="app-data-stack custom-department">
    <WorkspaceSummary context="Custom department overview" title={data?.department??'Department tools'}
      description="Manage your department’s tools and records."
      action={campuses.length>0&&<Field label="Campus">
        <select value={campusId??''} onChange={event=>switchCampus(event.target.value)}>
          {campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      stats={data?[
        ...(data.tools.register?[{label:'Active records',value:data.counts.active,note:''}]:[]),
        ...(data.tools.requests?[{label:'Open requests',value:data.counts.open,note:''}]:[]),
        ...(data.tools.inventory&&selected?[{label:'Low-stock items',value:data.counts.lowStock,note:'Below minimum stock'}]:[]),
        ...(data.tools.loans&&selected?[
          {label:'Open loans',value:data.counts.issued,note:''},
          {label:'Overdue loans',value:data.counts.overdue,note:''},
        ]:[]),
        ...(data.tools.bookings&&selected?[{label:'Bookings today',value:data.counts.bookingsToday??0,note:''}]:[]),
        ...(data.tools.tickets&&selected?[
          {label:'Open tickets',value:data.counts.openTickets??0,note:'Includes tickets in progress'},
          {label:'Urgent tickets',value:data.counts.urgentTickets??0,note:'Awaiting resolution'},
        ]:[]),
        ...(data.tools.compliance&&selected?[
          {label:'Compliance due soon',value:data.counts.complianceDueSoon??0,note:'Due today or within 30 days'},
          {label:'Compliance overdue',value:data.counts.complianceOverdue??0,note:'Past the due date'},
        ]:[]),
        ...(data.tools.roster&&selected?[
          {label:'Groups',value:data.counts.groups??0,note:''},
          {label:'Group members',value:data.counts.rosterMembers??0,note:'Unique students across groups'},
        ]:[]),
      ]:[]}/>
    <section className="arts-assets" aria-labelledby="custom-records-title" aria-busy={loading}>
      <header className="arts-assets-heading">
        <div><h2 id="custom-records-title">{data?.tools[data.tool]??'Department records'}</h2>{selected&&<p>{selected.name}</p>}</div>
        {selected&&data&&data.tool!=='approvals'&&(data.tool==='loans'
          ?<button type="button" className="button primary" disabled={!canEdit} onClick={()=>switchTool('inventory')}>Choose stock to issue</button>
          :data.tool==='bookings'
            ?<button type="button" className="button primary" disabled={!canEdit||!data.calendar?.resources.length}
              onClick={event=>openBooking(event.currentTarget)}>Book a slot</button>
            :<button type="button" className="button primary"
              disabled={!canEdit||(data.tool==='pipeline'&&!data.pipelineStages?.length)}
              onClick={event=>{
                if(data.tool==='compliance')openCompliance(event.currentTarget,'edit');
                else if(data.tool==='roster')openGroup(event.currentTarget);
                else open(event.currentTarget);
              }}>{data.tool==='roster'?'Create group':'Add '+itemWord}</button>)}
      </header>
      {loading&&!data&&<p role="status" className="arts-assets-message">Loading department records…</p>}
      {error&&<div role="alert" className="arts-assets-message">
        <p>{error}</p><button type="button" className="text-button" onClick={reload}>Retry</button>
        {(campus||tool)&&<button type="button" className="text-button" onClick={()=>{switchCampus('');switchTool(undefined)}}>
          Use my current assignments
        </button>}
      </div>}
      {data&&!selected&&<p className="arts-assets-message">Ask School Admin to assign you to a campus.</p>}
      {data&&selected&&<>
        {enabledTools.length>1&&<div className="arts-assets-tabs" role="group" aria-label="Department tools">
          {enabledTools.map(key=><button type="button" className="button" key={key} aria-pressed={data.tool===key}
          onClick={()=>switchTool(key)}>{data.tools[key]}</button>)}
        </div>}
        {data.pipelineStages&&<dl className="custom-pipeline-counts" aria-label="Cases by stage">
          {data.pipelineStages.map(stage=><div key={stage.id}><dt>{stage.name}</dt><dd>{stage.count}</dd></div>)}
        </dl>}
        {data.tool==='approvals'?<CustomDepartmentRequestApprovals key={selected.id} workspaceId={workspaceId}
          campusId={selected.id} readOnly={!canEdit} onChanged={reload}/>:<form className="custom-department-search" onSubmit={event=>{event.preventDefault();setQuery(input.trim());setPage(0);setNotice('')}}>
          <Field label={data.tool==='bookings'?'Search by resource or title':data.tool==='loans'?'Search by item or recipient':data.tool==='tickets'?'Search tickets by title or description':data.tool==='inventory'?'Search by item name or reference':data.tool==='roster'?'Search by group name':'Search by title or reference'}><input type="search" value={input} maxLength={100}
            onChange={event=>setInput(event.target.value)}/></Field>
          <button type="submit" className="button">Search</button>
          {query&&<button type="button" className="text-button" onClick={()=>{setInput('');setQuery('');setPage(0)}}>Clear search</button>}
        </form>}
        {notice&&<p role="status" className="arts-assets-message">{notice}</p>}
        {data.calendar&&data.today&&<>
          {!data.calendar.resources.length&&<p className="arts-assets-message">Ask School Admin to add bookable resources at this campus.</p>}
          {data.calendar.bookings.length>0?<BookingAgenda bookings={data.calendar.bookings} today={data.today}
            canEdit={canEdit} onCancel={openBooking}/>:data.calendar.resources.length>0&&
            <p className="arts-assets-message">{query?'No bookings match this search.':page>0
              ?'No bookings on this page.':'No bookings today or upcoming at this campus.'}</p>}
        </>}
        {data.tool!=='bookings'&&data.tool!=='approvals'&&!data.records.length&&<p className="arts-assets-message">{query?'No '+itemWord+'s match this search.':page>0
          ?'No '+itemWord+'s on this page.':'No '+itemWord+'s at this campus yet.'}</p>}
        {!!data.records.length&&<ul className="arts-assets-list custom-department-list">
          {data.records.map(record=><li key={record.id}>
            <div>
              <h3>{record.title}</h3>
              {record.reference&&<p>Reference {record.reference}</p>}
              {record.ticket&&<p>{record.ticket.assigneeName?'Assigned to '+record.ticket.assigneeName:
                record.ticket.assigneeId?'Assigned teammate is unavailable':'Unassigned'}</p>}
              {record.notes&&<p className="custom-department-notes">{record.notes}</p>}
              {record.ticket?.resolution&&<p className="custom-department-notes"><strong>Resolution</strong> {record.ticket.resolution}</p>}
              {record.loan&&<p>{loanRecipients[record.loan.recipientType]} · {record.loan.recipient} · Quantity {record.loan.quantity}</p>}
              {record.dueOn&&<p>{record.compliance&&record.status==='expiry'?'Expires':'Due'} <time dateTime={record.dueOn}>{dateLabel.format(new Date(record.dueOn))}</time></p>}
              {record.loan?.returnedOn&&<p>Returned <time dateTime={record.loan.returnedOn}>
                {dateLabel.format(new Date(record.loan.returnedOn))}
              </time></p>}
              {record.stock&&<dl className="custom-department-stock">
                <div><dt>On hand</dt><dd>{record.stock.quantity}</dd></div>
                <div><dt>Minimum</dt><dd>{record.stock.minimum}</dd></div>
                <div><dt>Condition</dt><dd>{inventoryConditions[record.stock.condition]}</dd></div>
              </dl>}
              <div className="custom-department-badges">
                {record.ticket&&<Badge tone={record.ticket.priority==='urgent'?'rose':
                  record.ticket.priority==='high'?'sand':'neutral'}>{ticketPriorities[record.ticket.priority]} priority</Badge>}
                {record.roster?<Badge tone="neutral">{record.roster.members} {record.roster.members===1?'member':'members'}</Badge>:
                  record.compliance?<ComplianceRecordSummary record={record}/>:record.loan?.overdue?<Badge tone="rose">Overdue</Badge>:record.stock?.low?<Badge tone="sand">Low stock</Badge>:
                  <Badge tone={['active','resolved'].includes(record.status)?'sage':record.status==='new'?'sand':'neutral'}>
                    {data.tool==='pipeline'?stageNames.get(record.status):
                      data.tool==='requests'&&Object.hasOwn(approvalRequestStatuses,record.status)?
                        approvalRequestStatuses[record.status as keyof typeof approvalRequestStatuses]:
                        data.tool!=='bookings'&&data.tool!=='approvals'&&data.tool!=='compliance'&&data.tool!=='roster'&&(customStatuses[data.tool] as Record<string,string>)[record.status]}
                  </Badge>}
              </div>
            </div>
            <div className={'custom-department-row-actions'+(record.compliance?' custom-compliance-actions':'')}>
              {record.roster?<button type="button" className="button" disabled={!canEdit}
                aria-label={'Manage '+record.title+' roster'} onClick={event=>openGroup(event.currentTarget,record)}>Manage roster</button>:
                record.compliance?<>
                <button type="button" className="button" disabled={!canEdit}
                  aria-label={(record.status==='expiry'?'Record renewal for ':'Record result for ')+record.title}
                  onClick={event=>openCompliance(event.currentTarget,'record',record)}>
                  {record.status==='expiry'?'Record renewal':'Record result'}
                </button>
                {record.compliance.latest&&<button type="button" className="button" disabled={!canEdit}
                  aria-label={'View history for '+record.title}
                  onClick={event=>openCompliance(event.currentTarget,'history',record)}>History</button>}
                <button type="button" className="button" disabled={!canEdit} aria-label={'Edit '+record.title}
                  onClick={event=>openCompliance(event.currentTarget,'edit',record)}>Edit</button>
              </>:record.loan?record.status==='issued'&&<button type="button" className="button" disabled={!canEdit}
                aria-label={'Record return for '+record.title+' issued to '+record.loan.recipient}
                onClick={event=>openMovement(event.currentTarget,'return',record)}>Record return</button>:
                <>
                  {record.stock&&record.stock.quantity>0&&record.status==='active'&&data.tools.loans&&
                    <button type="button" className="button" disabled={!canEdit} aria-label={'Issue stock for '+record.title}
                      onClick={event=>openMovement(event.currentTarget,'issue',record)}>Issue stock</button>}
                  {!(data.tool==='requests'&&Object.hasOwn(approvalRequestStatuses,record.status))&&
                    <button type="button" className="button" disabled={!canEdit}
                      aria-label={(data.tool==='pipeline'?'Move ':'Edit ')+record.title}
                      onClick={event=>open(event.currentTarget,record)}>{data.tool==='pipeline'?'Move case':'Edit'}</button>}
                </>}
            </div>
          </li>)}
        </ul>}
        {(page>0||data.hasMore)&&<nav aria-label={data.tool==='bookings'?'Booking pages':'Department record pages'} className="arts-assets-pagination">
          <button type="button" className="button" disabled={loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
          <span>Page {page+1}</span>
          <button type="button" className="button" disabled={loading||!data.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
        </nav>}
      </>}
    </section>
    {editor&&<RecordEditor workspaceId={workspaceId} editor={editor} returnFocus={returnFocus}
      onClose={()=>{setEditor(undefined);reload()}} onSaved={()=>{
        setNotice(editor.tool==='pipeline'&&editor.record?'Case moved.':
          ({register:'Record',requests:'Request',inventory:'Item',pipeline:'Case',tickets:'Ticket'})[editor.tool]+' saved.');
        setEditor(undefined);setQuery('');setInput('');setPage(0);reload();
      }}/>}
    {movement&&<MovementEditor workspaceId={workspaceId} movement={movement} returnFocus={returnFocus}
      onClose={()=>{setMovement(undefined);reload()}} onSaved={()=>{
        setNotice(movement.action==='issue'?'Stock issued.':'Return recorded.');
        setMovement(undefined);reload();
      }}/>}
    {complianceEditor&&(complianceEditor.action==='history'?
      <ComplianceHistoryDialog workspaceId={workspaceId} editor={complianceEditor} endpoint={endpoint}
        returnFocus={returnFocus} onClose={()=>setComplianceEditor(undefined)}/>:
      <ComplianceEditor workspaceId={workspaceId} editor={complianceEditor} endpoint={endpoint} returnFocus={returnFocus}
        onClose={()=>{setComplianceEditor(undefined);reload()}} onSaved={()=>{
          setNotice(complianceEditor.action==='edit'?'Compliance item saved.':
            complianceEditor.record?.status==='expiry'?'Renewal recorded.':'Inspection result recorded.');
          setComplianceEditor(undefined);setQuery('');setInput('');setPage(0);reload();
        }}/>)}
    {groupEditor&&(groupEditor.title!==undefined?
      <GroupRosterDialog workspaceId={workspaceId} groupId={groupEditor.id} campus={groupEditor.campus}
        title={groupEditor.title} endpoint={endpoint} returnFocus={returnFocus} onClose={()=>setGroupEditor(undefined)} onChanged={reload}/>:
      <CreateGroupDialog workspaceId={workspaceId} groupId={groupEditor.id} campus={groupEditor.campus}
        endpoint={endpoint} returnFocus={returnFocus} onClose={()=>setGroupEditor(undefined)}
        onChanged={()=>{
          setGroupEditor(undefined);setNotice('Group created.');setQuery('');setInput('');setPage(0);reload();
        }}/>)}
    {bookingEditor&&<BookingEditor workspaceId={workspaceId} editor={bookingEditor} endpoint={endpoint} returnFocus={returnFocus}
      onClose={()=>{setBookingEditor(undefined);reload()}} onSaved={()=>{
        setNotice(bookingEditor.booking?'Booking cancelled.':'Slot booked.');
        setBookingEditor(undefined);setQuery('');setInput('');setPage(0);reload();
      }}/>}
  </div>;
}

function RecordEditor({workspaceId,editor,returnFocus,onClose,onSaved}:{
  workspaceId:string;editor:Editor;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;onSaved:()=>void;
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const record=editor.record;
  const itemWord=itemNames[editor.tool];
  const inventory=editor.tool==='inventory';
  const pipeline=editor.tool==='pipeline';
  const ticket=editor.tool==='tickets';
  const [ticketStatus,setTicketStatus]=useState<ItTicket['status']>((record?.ticket?record.status as ItTicket['status']:undefined)??'open');
  const initialAssignee=editor.assignees?.find(person=>person.id===record?.ticket?.assigneeId)?.id??'';
  const [stage,setStage]=useState(record?.status??editor.stages?.[0]?.id??'');
  const moving=pipeline&&!!record;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const stock=inventory?{quantity:Number(values.quantity),minimumStock:Number(values.minimumStock),condition:values.condition}:{};
    const action=pipeline?{action:moving?'move_case':'add_case',stageId:stage}:ticket?{
      action:'save_ticket',assigneeId:values.assigneeId||null,resolution:values.resolution||null,
    }:{};
    setBusy(true);setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({...values,...stock,...action,workspaceId,campusId:editor.campus.id,tool:editor.tool,id:editor.id,
          revision:record?.revision??0,dueOn:values.dueOn||null})});
      onSaved();
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save. Try again.');
      setBusy(false);
    }
  }
  return <Modal title={(moving?'Move ':record?'Edit ':'Add ')+itemWord} eyebrow="" className="arts-asset-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{editor.label} · {editor.campus.name}</p>
        {moving?<p><strong>{record.title}</strong></p>:<>
          <Field label={inventory?'Item name':pipeline?'Case title':'Title'}><input name="title" required maxLength={120} defaultValue={record?.title}/></Field>
          {!ticket&&<Field label="Reference (optional)"><input name="reference" maxLength={80} defaultValue={record?.reference}/></Field>}
        </>}
        {inventory&&<>
          <div className="custom-department-stock-fields">
            <Field label="Quantity on hand">
              <input name="quantity" type="number" inputMode="numeric" step="1" min="0" max={maxStockQuantity}
                required defaultValue={record?.stock?.quantity??0}/>
            </Field>
            <Field label="Minimum stock" hint="Set to 0 to turn off the flag.">
              <input name="minimumStock" type="number" inputMode="numeric" step="1" min="0" max={maxStockQuantity}
                required defaultValue={record?.stock?.minimum??0}/>
            </Field>
          </div>
          <Field label="Condition"><select name="condition" defaultValue={record?.stock?.condition??'good'}>
            {Object.entries(inventoryConditions).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
        </>}
        {editor.tool==='tickets'&&<>
          <Field label="Issue description">
            <textarea name="description" required rows={3} maxLength={1200} defaultValue={record?.notes}/>
          </Field>
          <div className="custom-department-stock-fields">
            <Field label="Priority"><select name="priority" defaultValue={record?.ticket?.priority??'normal'}>
              {Object.entries(ticketPriorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select></Field>
            <Field label="Assigned teammate" hint={record?.ticket?.assigneeId&&!initialAssignee?
              'The previous assignee is no longer available at this campus.':undefined}>
              <select name="assigneeId" defaultValue={initialAssignee}>
                <option value="">Unassigned</option>
                {editor.assignees.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
            </Field>
          </div>
        </>}
        {editor.tool==='pipeline'?<Field label={moving?'Move to stage':'Stage'}>
          <select required value={stage} onChange={event=>setStage(event.target.value)}>
            {editor.stages.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </Field>:<Field label="Status"><select name="status" defaultValue={ticket?ticketStatus:record?.status??(editor.tool==='requests'?'new':'active')}
          onChange={ticket?event=>setTicketStatus(event.target.value as ItTicket['status']):undefined}>
          {Object.entries(customStatuses[editor.tool]).map(([value,label])=><option key={value} value={value}
            disabled={ticket&&!record&&value==='resolved'}>{label}</option>)}
        </select></Field>}
        {editor.tool==='requests'&&<Field label="Due date (optional)">
          <input name="dueOn" type="date" min="1900-01-01" max="2100-12-31" defaultValue={record?.dueOn??''}/>
        </Field>}
        {ticket&&ticketStatus==='resolved'&&<Field label="Resolution notes">
          <textarea name="resolution" required rows={3} maxLength={1200} defaultValue={record?.ticket?.resolution??''}/>
        </Field>}
        {!pipeline&&!ticket&&<Field label="Notes (optional)" hint="Use references for sensitive personal information.">
          <textarea name="notes" rows={3} maxLength={1200} defaultValue={record?.notes}/>
        </Field>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={moving&&stage===record.status}>
            {busy?'Saving…':moving?'Move case':'Save '+itemWord}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}


function MovementEditor({workspaceId,movement,returnFocus,onClose,onSaved}:{
  workspaceId:string;movement:Movement;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;onSaved:()=>void;
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {action,record,campus,id,today}=movement;
  const issuing=action==='issue';

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const issue=issuing?{itemId:record.id,recipientType:values.recipientType,recipient:values.recipient,
      quantity:Number(values.quantity),dueOn:values.dueOn}:{};
    setBusy(true);setError('');
    try{
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15_000),
        body:JSON.stringify({workspaceId,campusId:campus.id,action,id,...issue})});
      onSaved();
    }catch(caught){
      setError(caught instanceof Error&&caught.name!=='TimeoutError'?caught.message:'Could not save. Try again.');
      setBusy(false);
    }
  }

  return <Modal title={issuing?'Issue stock':'Record return'} eyebrow="" className="arts-asset-editor" returnFocus={returnFocus}
    closeOnBackdrop={!busy} onClose={()=>{if(!busy)onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">{record.title} · {campus.name}</p>
        {issuing?<>
          <Field label="Issue to"><select name="recipientType">
            {Object.entries(loanRecipients).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Recipient name" hint="Enter the person, class or event name.">
            <input name="recipient" required maxLength={120}/>
          </Field>
          <div className="custom-department-stock-fields">
            <Field label="Quantity" hint={record.stock?.quantity+' available'}>
              <input name="quantity" type="number" inputMode="numeric" min="1" max={record.stock?.quantity}
                step="1" required defaultValue={1}/>
            </Field>
            <Field label="Due date"><input name="dueOn" type="date" min={today} max="2100-12-31" required/></Field>
          </div>
        </>:<p>Return all {record.loan?.quantity} units issued to {record.loan?.recipient} to this campus’s stock.</p>}
        {error&&<p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{busy?'Saving…':issuing?'Issue stock':'Confirm return'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
