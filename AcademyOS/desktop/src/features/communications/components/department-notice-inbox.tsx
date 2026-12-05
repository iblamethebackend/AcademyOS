'use client';

import {useState} from 'react';
import type {DepartmentNotice,FamilyNoticeArchivePage,FamilyNoticeReceipt} from '@/features/family-portal/lib/family-portals';
import {NoticeItem} from './family-notice-item';
import {Pagination} from '@/shared/ui/pagination';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/family-portal/components/family-portal.css';
import {AppEmpty,AppError,AppLoading,AppSection} from '@/shared/ui/workspace-data';

const endpoint='/api/staff/department-notices';

export function DepartmentNoticeInbox({workspaceId}:{workspaceId:string}) {
  const request=useAcademicRequest();
  const [page,setPage]=useState(0);
  const [receipts,setReceipts]=useState<Record<string,FamilyNoticeReceipt>>({});
  const resource=useAcademicResource<FamilyNoticeArchivePage<DepartmentNotice>>(
    endpoint+'?'+new URLSearchParams({workspaceId,page:String(page)}),
  );
  const data=resource.data;
  return <AppSection className="family-admin" id="department-notices" title="Department notices"
    description="Notices sent to your department. Open one to mark it read or acknowledge it."
    actions={<button className="button" type="button" disabled={resource.loading} onClick={resource.reload}>Refresh</button>}>
    {resource.loading&&<AppLoading label="Loading department notices…"/>}
    {resource.error&&<AppError message={resource.error} onRetry={resource.reload}/>}
    {data&&(data.notices.length?<ul className="family-list">{data.notices.map(notice=>{
      const receipt=receipts[notice.id];
      return <NoticeItem key={notice.id} notice={{
        ...notice,readAt:notice.readAt??receipt?.readAt??null,
        acknowledgedAt:notice.acknowledgedAt??receipt?.acknowledgedAt??null,
      }} showYear recordReceipt={action=>request<FamilyNoticeReceipt>(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
        body:JSON.stringify({workspaceId,id:notice.id,action}),
      })} onReceipt={value=>setReceipts(previous=>({...previous,[notice.id]:value}))}/>;
    })}</ul>:<AppEmpty compact title={page>0?'Nothing on this page':'Inbox is empty'}>{page>0?'No notices on this page.':'No department notices have been sent to you.'}</AppEmpty>)}
    <Pagination label="Notice archive pages" className="family-notice-pagination" page={page} hasMore={data?.hasMore} loading={resource.loading} onChange={setPage}/>
  </AppSection>;
}
