'use client';

import {useState,type FormEvent} from 'react';
import {approvalWorkflows,type ApprovalRole,type ApprovalRouting,type ApprovalWorkflow} from '@/features/communications/lib/approvals';
import {useSetup} from '@/features/school-setup/components/setup-context';
import {Field} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/communications/styles/approvals.css';

const endpoint='/api/workspace/approval-routing';

export function WorkspaceApprovalRouting() {
  const {workspaceId,cloud} = useSetup();
  const [selected,setSelected] = useState('');
  const [message,setMessage] = useState('');
  const resource = useAcademicResource<ApprovalRouting>(cloud&&workspaceId ? endpoint+'?'+new URLSearchParams({workspaceId}) : undefined,true);
  if (!cloud || !workspaceId) return null;
  const data = resource.data;
  const campus = data?.campuses.find(c=>c.id===selected) ?? data?.campuses[0];
  return <section className="card form-card approvals-panel" aria-labelledby="approval-routing-title" id="approval-routing">
    <h2 id="approval-routing-title">Approval routing</h2>
    <p>Choose the role that reviews each workflow at a campus. Changes apply to pending requests.</p>
    {message && <p role="status">{message}</p>}
    {resource.loading&&!data && <p role="status">Loading approval routing…</p>}
    {resource.error && <p role="alert" className="error">{resource.error} <button className="text-button" onClick={resource.reload}>Retry</button></p>}
    {data && (campus ? <>
      <Field label="Campus"><select value={campus.id} onChange={event=>{setSelected(event.target.value);setMessage('')}}>
        {data.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      <div className="approval-routes">
        {(Object.keys(approvalWorkflows) as ApprovalWorkflow[]).map(workflow=>{
          const rule=data.rules.find(row=>row.campus_id===campus.id&&row.workflow===workflow);
          return <RoutingField key={campus.id+':'+workflow+':'+(rule?.revision ?? 0)} workspaceId={workspaceId}
            campus={campus.id} workflow={workflow} reviewer={rule?.reviewer ?? 'Principal'} revision={rule?.revision ?? 0}
            loading={resource.loading} saved={()=>{setMessage(approvalWorkflows[workflow]+' routing saved.');resource.reload()}}/>;
        })}
      </div>
    </> : <p>Add a campus before configuring approval routing.</p>)}
  </section>;
}

function RoutingField({workspaceId,campus,workflow,reviewer,revision,loading,saved}:{
  workspaceId:string;campus:string;workflow:ApprovalWorkflow;reviewer:ApprovalRole;revision:number;loading:boolean;saved:()=>void;
}) {
  const [next,setNext] = useState(reviewer);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading || next===reviewer) return;
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campus,workflow,reviewer:next,revision,
      })});
      saved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The approval route could not be saved.');
    } finally {setBusy(false)}
  }
  return <form className="approval-route" onSubmit={save}>
    <Field label={approvalWorkflows[workflow]}><select value={next} disabled={busy||loading}
      onChange={event=>setNext(event.target.value as ApprovalRole)}>
      <option value="Principal">Principal assigned to campus</option>
      <option value="Director">Director</option>
    </select></Field>
    <button className="button" type="submit" disabled={busy||loading||next===reviewer}>
      {busy?'Saving…':'Save '+approvalWorkflows[workflow].toLowerCase()+' routing'}
    </button>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}
