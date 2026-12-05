'use client';

import {departmentStaffRole} from '@/features/custom-department/lib/custom-department';
import {useEffect,useState,type FormEvent} from 'react';
import type {Member} from '@/features/school-setup/lib/model';
import {hostelRole} from '@/features/hostel/lib/hostel';
import {canteenRole} from '@/features/canteen/lib/canteen';
import {alumniRole} from '@/features/alumni/lib/alumni-outreach';
import {uniformBookStoreRole} from '@/features/store/lib/uniform-book-store';
import type {CloudWorkspace} from '@/features/school-setup/lib/cloud-workspace';
import type {AdditionalWorkspaceRole} from '@/features/people/lib/workspace-roles';
import {Modal} from '@/shared/ui/primitives';
import '@/features/people/styles/workspace-roles.css';

type Assignments = {primaryRole:string; assigned:AdditionalWorkspaceRole[]; options:AdditionalWorkspaceRole[]};
const descriptions:Record<AdditionalWorkspaceRole,string> = {
  Teacher:'Own assigned classes and subjects',
  Director:'School-wide oversight of teachers and assigned work',
  'Science Labs':'Manage lab bookings and equipment at assigned campuses',
  'Performing Arts':'Manage instruments, costumes and loans at assigned campuses',
  'Sports & Physical Education':'Manage teams, fixtures and equipment at assigned campuses',
  Transport:'Manage vehicles, drivers, and routes at assigned campuses',
  HR:'Manage staff records and leave entitlements at assigned campuses',
  'Medical Room':'Record infirmary visits and parent callbacks at assigned campuses',
  Counsellor:'Manage private sessions and referrals for assigned students',
  'Safeguarding Lead':'Receive private safeguarding escalations at assigned campuses',
  'Facilities & Stores':'Manage maintenance work orders at assigned campuses',
  'School IT':'Manage helpdesk tickets and devices at assigned campuses',
  [canteenRole]:'Manage menus, allergen labels and stock at assigned campuses',
  [departmentStaffRole]:'Operate the assigned custom department at assigned campuses',
  [alumniRole]:'Manage alumni and events at assigned campuses',
  [uniformBookStoreRole]:'Manage the catalogue and uniform stock at assigned campuses',
  [hostelRole]:'Manage hostel rooms and student bed assignments at assigned campuses',
};

export function WorkspaceRoleAssignment({workspaceId,revision,member,onClose,onSaved}:{
  workspaceId:string;revision:number;member:Member;onClose:()=>void;onSaved:(workspace:CloudWorkspace)=>void;
}) {
  const [configuration,setConfiguration] = useState<Assignments|null>(null);
  const [assigned,setAssigned] = useState<AdditionalWorkspaceRole[]>([]);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({workspaceId,memberId:member.id});
    fetch('/api/workspace/roles?' + params,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Role assignments could not be loaded.');
      if (controller.signal.aborted) return;
      setConfiguration(result);
      setAssigned(result.assigned);
    }).catch(error=>{
      if (!controller.signal.aborted) setError(error.message || 'Role assignments could not be loaded.');
    }).finally(()=>{
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [workspaceId,member.id]);

  const changed = configuration && (configuration.assigned.length !== assigned.length ||
    !configuration.assigned.every(role => assigned.includes(role)));

  async function save(event:FormEvent) {
    event.preventDefault();
    if (saving || !changed) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/workspace/roles', {
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,memberId:member.id,revision,roles:assigned}),
      });
      const result = await response.json();
      if(!response.ok) throw new Error(result.error || 'Roles could not be saved.');
      onSaved(result.workspace);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Roles could not be saved.');
      setSaving(false);
    }
  }

  return <Modal title="Manage roles" eyebrow={member.name} className="workspace-role-dialog" onClose={()=>{if(!saving)onClose()}} closeOnBackdrop={!saving}>
    <form className="modal-body workspace-role-form" onSubmit={save} aria-busy={loading||saving}>
      {loading&&<p role="status">Checking account access…</p>}
      {configuration&&<>
        <p className="workspace-role-primary"><span>Primary role</span><strong>{configuration.primaryRole}</strong></p>
        <fieldset disabled={saving}>
          <legend>Additional roles</legend>
          {configuration.options.map(role=><label className="workspace-role-choice" key={role}>
            <input type="checkbox" checked={assigned.includes(role)} onChange={event=>{
              setError('');
              setAssigned(current=>event.target.checked?[...current,role]:current.filter(item=>item!==role));
            }}/>
            <span><strong>{role}</strong><small>{descriptions[role]}</small></span>
          </label>)}
        </fieldset>
      </>}
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="button" type="button" disabled={saving} onClick={onClose}>{configuration?'Cancel':'Close'}</button>
        {configuration&&<button className="button primary" type="submit" disabled={saving||!changed}>{saving?'Saving…':'Save roles'}</button>}
      </div>
    </form>
  </Modal>;
}
