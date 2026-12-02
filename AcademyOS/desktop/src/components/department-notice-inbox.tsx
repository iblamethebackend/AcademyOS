'use client';

import {useState} from 'react';
import type {DepartmentNotice,FamilyNoticeArchivePage,FamilyNoticeReceipt} from '@/lib/family-portals';
import {NoticeItem} from './family-notice-item';
import {NoticeArchivePagination} from './notice-archive-pagination';
import {academicRequest,useAcademicResource} from './use-academic-resource';
import './family-portal.css';
import {AppLoading} from './ui/workspace-data';

const endpoint='/api/staff/department-notices';

export function DepartmentNoticeInbox({workspaceId}:{workspaceId:string}) {
  const [page,setPage]=useState(0);
  const [receipts,setReceipts]=useState<Record<string,FamilyNoticeReceipt>>({});
  const resource=useAcademicResource<FamilyNoticeArchivePage<DepartmentNotice>>(
    endpoint+'?'+new URLSearchParams({workspaceId,page:String(page)}),
  );
  const data=resource.data;
  return <section className="staff-card family-admin" id="department-notices" aria-labelledby="department-notices-title">
    <div className="family-admin-actions family-notices-heading">
      <h2 id="department-notices-title">Department notices</h2>
      <button className="button" type="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>
    </div>
    {resource.loading&&<AppLoading label="Loading department notices…"/>}
    {resource.error&&<p role="alert" className="error">{resource.error}{' '}
      <button className="text-button" type="button" onClick={resource.reload}>Retry</button>
    </p>}
    {data&&(data.notices.length?<ul className="family-list">{data.notices.map(notice=>{
      const receipt=receipts[notice.id];
      return <NoticeItem key={notice.id} notice={{
        ...notice,readAt:notice.readAt??receipt?.readAt??null,
        acknowledgedAt:notice.acknowledgedAt??receipt?.acknowledgedAt??null,
      }} showYear recordReceipt={action=>academicRequest<FamilyNoticeReceipt>(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
        body:JSON.stringify({workspaceId,id:notice.id,action}),
      })} onReceipt={value=>setReceipts(previous=>({...previous,[notice.id]:value}))}/>;
    })}</ul>:<p>{page>0?'No notices on this page.':'No department notices have been sent to you.'}</p>)}
    <NoticeArchivePagination page={page} hasMore={data?.hasMore} loading={resource.loading} onPageChange={setPage}/>
  </section>;
}
