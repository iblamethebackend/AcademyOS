'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {Icon} from '@/shared/ui/icons';
import '@/features/people/styles/workspace-roles.css';

export function WorkspaceRoleSwitcher({workspaceId,currentRole,disabled}:{workspaceId:string;currentRole:string;disabled?:boolean}) {
  const [roles,setRoles] = useState<string[]>([]);
  const [selection,setSelection] = useState(currentRole);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/account/roles?' + new URLSearchParams({workspaceId}), {signal:controller.signal,cache:'no-store'})
      .then(async response => {
        if (!response.ok) return;
        const {roles} = await response.json() as {roles:string[]};
        if (controller.signal.aborted) return;
        setRoles(roles);
        setSelection(roles.includes(currentRole) ? currentRole : roles[0] ?? '');
      }).catch(() => {});
    return () => controller.abort();
  }, [workspaceId,currentRole]);

  if (roles.length < 2) return null;
  async function switchRole(event: FormEvent) {
    event.preventDefault();
    if (busy || disabled || selection === currentRole) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/account/roles', {
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,role:selection}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The role could not be switched.');
      location.assign(result.destination);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The role could not be switched.');
      setBusy(false);
    }
  }
  return <form className="workspace-role-switcher" onSubmit={switchRole} aria-busy={busy}>
    <label><span>Workspace role</span>
      <select value={selection} disabled={busy||disabled} onChange={event=>{setSelection(event.target.value);setError('')}}>
        {roles.map(role=><option key={role} value={role}>{role}{role===currentRole?' (current)':''}</option>)}
      </select>
    </label>
    <button className="button" type="submit" disabled={busy||disabled||selection===currentRole}>{busy?'Switching…':'Switch role'}<Icon name="arrow" size={15}/></button>
    {error&&<p role="alert" className="error">{error}</p>}
  </form>;
}
