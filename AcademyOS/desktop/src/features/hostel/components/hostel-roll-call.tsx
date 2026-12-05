'use client';

import {useEffect,useState} from 'react';
import {
  hostelRollCallViews,type HostelRollCall,type HostelRollCallBoarder,type HostelRollCallMark,type HostelRollCallView,
} from '@/features/hostel/lib/hostel-roll-call';
import {dateLabel} from '@/features/teacher/lib/model';
import {TransportPagination} from '@/shared/ui/pagination';
import {Badge} from '@/shared/ui/primitives';
import {Metrics} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/hostel/roll-call';
const markOptions=[['present','Present'],['absent','Absent']] as const;
const empty={
  all:'Boarders appear here once they have an active bed assignment.',
  unaccounted:'Everyone is accounted for at your selected campuses.',
  leave:'No boarders are currently out on approved leave.',
};

export function HostelNightRollCall({workspaceId,campus}:{workspaceId:string;campus:string}) {
  const [view,setView]=useState<HostelRollCallView>('all');
  const [page,setPage]=useState(0);
  const [notice,setNotice]=useState('');
  const params=new URLSearchParams({workspaceId,view,page:String(page)});
  if (campus) params.set('campus',campus);
  const {data,error,loading,reload}=useAcademicResource<HostelRollCall>(endpoint+'?'+params,true);
  const clock=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:data?.timezone??'UTC'});

  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) reload()};
    const timer=window.setInterval(refresh,30_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[reload]);

  return <section id="hostel-roll-call" className="arts-assets hostel-roll-call" aria-labelledby="hostel-roll-call-title">
    <header className="arts-assets-heading">
      <div><h2 id="hostel-roll-call-title">Night roll call</h2>
        {data && <p>Night of <time dateTime={data.date}>
          {dateLabel(data.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}</time></p>}
      </div>
      {data && <button type="button" className="button" aria-label="Refresh roll call" disabled={loading} onClick={reload}>
        Refresh
      </button>}
    </header>
    {data && <Metrics entries={[
      {label:'Present',value:data.counts.present},
      {label:'Absent',value:data.counts.absent},
      {label:'Out on leave',value:data.counts.onLeave},
      {label:'Unaccounted for',value:data.counts.unaccounted},
    ]}/>}
    <nav className="arts-assets-tabs" aria-label="Roll call views">
      {(Object.entries(hostelRollCallViews) as [HostelRollCallView,string][]).map(([id,label])=>
        <button key={id} type="button" className="button" aria-pressed={view===id}
          onClick={()=>{setView(id);setPage(0);setNotice('')}}>{label}</button>)}
    </nav>
    {view==='unaccounted' && <p className="arts-assets-message">
      Includes absent and unchecked boarders, plus overdue returns.
    </p>}
    <span className="hostel-attendance-feedback" role="status">{notice}</span>
    {error && <p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {loading && !data && <p role="status" className="arts-assets-message">Loading the roll call roster…</p>}
    {data && (data.records.length ? <ul className="arts-assets-list" aria-label={hostelRollCallViews[view]}>
      {data.records.map(boarder=><RollCallRow key={data.date+':'+boarder.assignmentId}
        boarder={boarder} campusName={data.campuses.find(item=>item.id===boarder.campusId)?.name}
        date={data.date} clock={clock} workspaceId={workspaceId} refreshing={loading} onRefresh={reload}
        onSaved={mark=>setNotice(boarder.name+' marked '+mark+'.')} onSaveStart={()=>setNotice('')}/>)}
    </ul>:<p className="arts-assets-message">{!data.campuses.length?'Ask School Admin to assign you to a campus.'
      :page>0?'There are no more boarders on this page.':empty[view]}</p>)}
    <TransportPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
  </section>;
}

function RollCallRow({boarder,campusName,date,clock,workspaceId,refreshing,onRefresh,onSaved,onSaveStart}:{
  boarder:HostelRollCallBoarder;campusName?:string;date:string;clock:Intl.DateTimeFormat;workspaceId:string;
  refreshing:boolean;onRefresh:()=>void;onSaved:(mark:HostelRollCallMark)=>void;onSaveStart:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function mark(status:HostelRollCallMark) {
    if (busy || refreshing || boarder.status===status || boarder.status==='on_leave') return;
    setBusy(true);
    setError('');
    onSaveStart();
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,assignmentId:boarder.assignmentId,date,status,revision:boarder.revision,
      })});
      onSaved(status);
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'This roll call mark could not be saved.');
    } finally {
      setBusy(false);
      onRefresh();
    }
  }

  return <li className="arts-asset-row">
    <div className="arts-asset-main">
      <h3>{boarder.name}{boarder.reference && <> <small>{boarder.reference}</small></>}</h3>
      <p>{[campusName,boarder.roomName].filter(Boolean).join(' · ')}</p>
      {boarder.expectedReturnAt && <p>Expected return{' '}
        <time dateTime={boarder.expectedReturnAt}>{clock.format(new Date(boarder.expectedReturnAt))}</time>
      </p>}
      {error && <p role="alert" className="error">{error}</p>}
      <span className="hostel-attendance-feedback" role="status">{busy?'Saving roll call mark…':''}</span>
    </div>
    {boarder.status==='on_leave'?<div className="arts-asset-controls">
      <Badge tone="blue">Out on approved leave</Badge>
      {boarder.overdue && <Badge tone="rose">Overdue return</Badge>}
    </div>:<div className="arts-asset-controls" role="group" aria-label={'Roll call for '+boarder.name}>
      {boarder.status==='unmarked' && <Badge tone="sand">{boarder.revision?'Recheck after return':'Not yet checked'}</Badge>}
      {boarder.status==='absent' && <Badge tone="rose">Unaccounted for</Badge>}
      {markOptions.map(([status,label])=><button key={status} type="button" className="button hostel-attendance-mark"
        aria-label={'Mark '+boarder.name+' '+status} aria-pressed={boarder.status===status}
        aria-disabled={busy || refreshing || boarder.status===status} onClick={()=>mark(status)}>{label}</button>)}
    </div>}
  </li>;
}
