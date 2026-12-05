'use client';

import {useEffect,useState} from 'react';
import {hostelMeals,type HostelMeal} from '@/features/hostel/lib/hostel';
import type {MessAttendancePage,MessStatus,MessStudent} from '@/features/hostel/lib/hostel-mess-attendance';
import {dateLabel} from '@/features/teacher/lib/model';
import {TransportPagination} from '@/shared/ui/pagination';
import {Badge} from '@/shared/ui/primitives';
import {Metrics} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/hostel/mess-attendance';
const statuses={present:'Present',absent:'Absent'} as const;

export function HostelMessAttendance({workspaceId,campus}:{workspaceId:string;campus:string}) {
  const [meal,setMeal]=useState<HostelMeal>('breakfast');
  const [page,setPage]=useState(0);
  const params=new URLSearchParams({workspaceId,meal,page:String(page)});
  if (campus) params.set('campus',campus);
  const {data,error,loading,reload}=useAcademicResource<MessAttendancePage>(endpoint+'?'+params,true);
  const counts=data?.counts[meal];

  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) reload()};
    const timer=window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[reload]);

  return <section id="hostel-mess-attendance" className="arts-assets hostel-mess" aria-labelledby="hostel-mess-title">
    <header className="arts-assets-heading">
      <div><h2 id="hostel-mess-title">Mess attendance</h2>
        {data && <p>Today · <time dateTime={data.date}>
          {dateLabel(data.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}
        </time></p>}</div>
    </header>
    <nav className="arts-assets-tabs" aria-label="Meals">
      {(Object.entries(hostelMeals) as [HostelMeal,string][]).map(([key,label])=>
        <button key={key} type="button" className="button" aria-pressed={meal===key} onClick={()=>{setMeal(key);setPage(0)}}>
          {label}
        </button>
      )}
    </nav>
    {counts && <Metrics entries={[
      {label:'Present',value:counts.present},
      {label:'Absent',value:counts.absent},
      {label:'Unmarked',value:counts.unmarked},
    ]}/>}
    {error && <p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button>
    </p>}
    {loading && !data && <p role="status" className="arts-assets-message">Loading {hostelMeals[meal].toLowerCase()} attendance…</p>}
    {data && (data.records.length ? <ul aria-label={hostelMeals[meal]+' roster'} className="arts-assets-list">
      {data.records.map(student=><MessAttendanceRow key={data.date+':'+meal+':'+student.campusId+':'+student.studentId}
        student={student} campusName={data.campuses.find(entry=>entry.id===student.campusId)?.name}
        workspaceId={workspaceId} date={data.date} meal={meal} refreshing={loading} onRefresh={reload}/>)}
    </ul> : <p className="arts-assets-message">{!data.campuses.length?'Ask School Admin to assign you to a campus.'
      :page>0?'There are no more students on this page.':'Students appear here once they have an active hostel bed assignment.'}</p>)}
    <TransportPagination page={page} hasMore={data?.hasMore} loading={loading} onChange={setPage}/>
  </section>;
}

function MessAttendanceRow({student,campusName,workspaceId,date,meal,refreshing,onRefresh}:{
  student:MessStudent;campusName?:string;workspaceId:string;date:string;meal:HostelMeal;refreshing:boolean;onRefresh:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  async function mark(status:MessStatus) {
    if (!student.assignmentId || busy || refreshing || student.status===status) return;
    setBusy(true);setError('');setNotice('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,assignmentId:student.assignmentId,date,meal,status,revision:student.revision,
      })});
      setNotice(student.name+' marked '+status+'.');
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'This attendance mark could not be saved.');
    } finally {
      setBusy(false);
      onRefresh();
    }
  }

  return <li className="arts-asset-row">
    <div className="arts-asset-main">
      <h3>{student.name}{student.reference && <> <small>{student.reference}</small></>}</h3>
      <p>{[campusName,student.roomName??'Bed released'].filter(Boolean).join(' · ')}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <span className="hostel-attendance-feedback" role="status">{busy?'Saving attendance…':notice}</span>
    </div>
    {student.assignmentId ? <div className="arts-asset-controls" role="group" aria-label={'Attendance for '+student.name}>
      {!student.status && <Badge tone="neutral">Unmarked</Badge>}
      {(Object.entries(statuses) as [MessStatus,string][]).map(([status,label])=>
        <button key={status} className="button hostel-attendance-mark" type="button" aria-pressed={student.status===status}
          aria-label={'Mark '+student.name+' '+status} aria-disabled={busy || refreshing || student.status===status}
          onClick={()=>mark(status)}>{label}</button>
      )}
    </div>:<Badge tone={student.status==='present'?'sage':'rose'}>{student.status?statuses[student.status]:'Unmarked'}</Badge>}
  </li>;
}
