'use client';

import {useState,type RefObject} from 'react';
import {familyRoleLabels,type FamilyNotice,type FamilyNoticeReceiptsView} from '@/features/family-portal/lib/family-portals';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {dateFormat} from '@/shared/lib/dates';

export function DirectorNoticeReceipts({workspaceId,notice,returnFocus,onClose}:{
  workspaceId:string;notice:FamilyNotice;returnFocus:RefObject<HTMLButtonElement|null>;onClose:()=>void;
}) {
  const [page,setPage]=useState(0);
  const {data,loading,error,reload}=useAcademicResource<FamilyNoticeReceiptsView>(
    '/api/staff/family-notices?'+new URLSearchParams({workspaceId,notice:notice.id,page:String(page)}),
    true,
  );
  const formatter=data&&dateFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:data.timezone});

  return <Modal title="Notice receipts" eyebrow="" className="family-notice-receipts-dialog" wide
    returnFocus={returnFocus} onClose={onClose}>
    <div className="modal-body">
      <p className="family-notice-receipts-title">{notice.title}</p>
      {loading&&<p role="status">Loading receipts…</p>}
      {error&&<p role="alert" className="error">{error}{' '}
        <button className="text-button" type="button" onClick={reload}>Retry</button>
      </p>}
      {data&&formatter&&<>
        <div className="family-notice-receipts-summary">
          <dl className="family-stats">
            <div><dt>Read</dt><dd>{data.readCount}</dd></div>
            <div><dt>Acknowledged</dt><dd>{data.acknowledgedCount}</dd></div>
          </dl>
          <button className="button" type="button" disabled={loading} onClick={reload}>Refresh</button>
        </div>
        {data.receipts.length>0?<ul className="family-list" aria-label="Readers">
          {data.receipts.map(receipt=><li key={receipt.role==='staff'?receipt.memberId:receipt.linkId} className="family-notice-receipt-row">
            <div>
              {receipt.role==='staff'?<><strong>{receipt.staffName}</strong><small>{receipt.email}</small></>:
                <><strong>{receipt.email}</strong><small>{familyRoleLabels[receipt.role]} · {receipt.studentName||'Student record unavailable'}</small></>}
            </div>
            <div>
              <small>Read <time dateTime={receipt.readAt}>{formatter.format(new Date(receipt.readAt))}</time></small>
              {receipt.acknowledgedAt&&<small>Acknowledged <time dateTime={receipt.acknowledgedAt}>{
                formatter.format(new Date(receipt.acknowledgedAt))
              }</time></small>}
            </div>
          </li>)}
        </ul>:<p>{page>0?'No receipts on this page.':'No reads recorded yet.'}</p>}
      </>}
      {(page>0||data?.hasMore)&&<nav aria-label="Receipt pages" className="family-notice-pagination">
        <button className="button" type="button" disabled={loading||page===0} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button className="button" type="button" disabled={loading||!data?.hasMore} onClick={()=>setPage(value=>value+1)}>Next</button>
      </nav>}
    </div>
  </Modal>;
}
