'use client';

import { AppLoading } from '@/shared/ui/workspace-data';
import {useState} from 'react';
import {Download,FileText} from 'lucide-react';
import {payslipApprovalDate,payslipBreakdown,payslipMonth,payslipsEndpoint,type PayslipPage} from '@/features/hr/lib/hr-payslips';
import {Card,EmptyState} from '@/shared/ui/workspace-surface';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './staff-payslips.css';

export function StaffPayslips({workspaceId,title='My payslips'}:{workspaceId:string;title?:string}) {
  const [page,setPage]=useState(0);
  const [downloading,setDownloading]=useState<string>();
  const [downloadError,setDownloadError]=useState<{month:string;message:string}>();
  const params=new URLSearchParams({workspaceId});
  const base=payslipsEndpoint+'?'+params;
  const {data,error,loading,reload}=useAcademicResource<PayslipPage>(base+'&page='+page);

  async function download(month:string) {
    setDownloading(month);
    setDownloadError(undefined);
    try {
      const response=await fetch(base+'&month='+month,{cache:'no-store'});
      if(!response.ok||response.headers.get('Content-Type')!=='application/pdf') {
        const problem=await response.json().catch(()=>null);
        throw new Error(problem?.error||'The PDF could not be downloaded. Try again.');
      }
      const url=URL.createObjectURL(await response.blob());
      const link=document.createElement('a');
      link.href=url;
      link.download='payslip-'+month+'.pdf';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(caught) {
      setDownloadError({month,message:caught instanceof Error?caught.message:'The PDF could not be downloaded. Try again.'});
    } finally {setDownloading(undefined)}
  }

  return <div id="staff-payslips" className="staff-payslips" data-ph-no-capture>
    <Card title={title}>
      {loading&&<AppLoading label="Loading payslips…"/>}
      {error&&<div role="alert">
        <p>{error}</p>
        <button type="button" className="button" onClick={reload}>Try again</button>
      </div>}
      {data&&data.payslips.length===0&&<EmptyState icon={FileText} title="No approved payslips yet">
        Your payslips will appear here after your school approves payroll.
      </EmptyState>}
      {data&&data.payslips.length>0&&<ul className="staff-payslip-list">
        {data.payslips.map(slip=>{
          const month=payslipMonth(slip.month);
          const breakdown=payslipBreakdown(slip);
          return <li key={slip.month}>
            <details>
              <summary>
                <span><strong>{month}</strong><small>{slip.campus}</small></span>
                <span className="staff-payslip-net"><small>Net pay</small><strong>{breakdown.at(-1)?.amount}</strong></span>
              </summary>
              <div className="staff-payslip-detail">
                <p><strong>{slip.name}</strong> · {slip.role}</p>
                <p>Payroll approved {payslipApprovalDate(slip.approvedAt,data.timeZone)}</p>
                <dl>
                  {breakdown.map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.amount}</dd></div>)}
                </dl>
                <button type="button" className="button" disabled={!!downloading} onClick={()=>void download(slip.month)}
                  aria-label={`Download ${month} payslip PDF`}>
                  <Download size={16} aria-hidden="true"/>{downloading===slip.month?'Downloading…':'Download PDF'}
                </button>
                {downloadError?.month===slip.month&&<p role="alert">{downloadError.message}</p>}
              </div>
            </details>
          </li>;
        })}
      </ul>}
      {(page>0||data?.hasMore)&&<nav className="staff-payslip-pages" aria-label="Payslip pages">
        <button type="button" className="button" disabled={loading||page===0} onClick={()=>setPage(page-1)}>Newer</button>
        <button type="button" className="button" disabled={loading||!data?.hasMore} onClick={()=>setPage(page+1)}>Older</button>
      </nav>}
    </Card>
  </div>;
}
