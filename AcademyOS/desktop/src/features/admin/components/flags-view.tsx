'use client';

import { Zap } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceHeader } from '@/components/ui/application-shell';
import { AppEmpty, AppSection } from '@/components/ui/workspace-data';
import { adminCan } from '../lib/permissions';
import type { AdminRole, FeatureFlag, Plan } from '../lib/types';
import { Badge, ConfirmSheet, Field, ReadOnlyNote, Sheet, useAdminAction } from './ui';

export function FlagsView({ flags, plans, role, startCreating }: { flags: FeatureFlag[]; plans: Plan[]; role: AdminRole; startCreating: boolean }) {
  const editable = adminCan(role, 'flag.update');
  const [editing, setEditingState] = useState<FeatureFlag | 'new' | null>(startCreating && adminCan(role, 'flag.create') ? 'new' : null);
  const [removing, setRemoving] = useState<FeatureFlag | null>(null);
  const { run, busy, error, setError } = useAdminAction();
  const setEditing = (value: FeatureFlag | 'new' | null) => { setError(''); setEditingState(value); };

  return <div className="adm-page">
    <WorkspaceHeader title="Feature flags" description="Each school gets the global default, then its plan's setting, then any school override."
      actions={adminCan(role, 'flag.create') && <button type="button" className="button primary" onClick={() => setEditing('new')}>New flag</button>}/>
    {!editable && <ReadOnlyNote/>}
    <AppSection title="Flags" description="Server code reads the result with tenantFeatures(workspaceId).">
      {flags.length ? <div className="adm-table-scroll"><table className="adm-table adm-flag-table" aria-label="Feature flags">
        <thead><tr><th>Flag</th><th>Global default</th>{plans.map(plan => <th key={plan.id}>{plan.name}</th>)}<th data-align="end">School overrides</th><th/></tr></thead>
        <tbody>{flags.map(flag => <tr key={flag.key}>
          <td data-label="Flag"><span className="adm-cell-person"><strong>{flag.name}</strong><small className="adm-mono">{flag.key}</small>
            {flag.description && <small>{flag.description}</small>}</span></td>
          <td data-label="Global default">
            <label className="adm-switch"><input type="checkbox" role="switch" checked={flag.defaultEnabled} disabled={!editable || !!busy}
              onChange={event => void run('flag.update', { key: flag.key, default_enabled: event.target.checked }, { success: flag.name + (event.target.checked ? ' on by default' : ' off by default') })}/>
              <span aria-hidden="true"/><span className="app-sr-only">{flag.name} default</span></label>
          </td>
          {plans.map(plan => { const value = plan.features[flag.key]; return <td key={plan.id} data-label={plan.name}>
            {value === undefined ? <span className="adm-muted">Default</span> : <Badge tone={value ? 'good' : 'neutral'}>{value ? 'On' : 'Off'}</Badge>}</td>; })}
          <td data-label="School overrides" data-align="end">{flag.overrides || '-'}</td>
          <td data-align="end">{editable && <button type="button" className="text-button" onClick={() => setEditing(flag)}>Edit</button>}</td>
        </tr>)}</tbody>
      </table></div> : <AppEmpty icon={Zap} title="No feature flags" action={adminCan(role, 'flag.create') && <button type="button" className="button primary" onClick={() => setEditing('new')}>New flag</button>}>
        Flags let you roll modules out by plan or to individual schools.</AppEmpty>}
      {error && !editing && <p className="adm-form-error" role="alert">{error}</p>}
    </AppSection>

    <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'New feature flag' : 'Edit ' + (editing?.name ?? 'flag')}
      description="Set plan values on the Plans screen and school overrides on each school's Features tab." busy={!!busy} error={error}
      onSubmit={async event => {
        const form = new FormData(event.currentTarget);
        const args = { key: editing === 'new' ? String(form.get('key')).trim() : editing?.key, name: form.get('name'), description: form.get('description'), default_enabled: form.get('default') === 'on' };
        if (await run(editing === 'new' ? 'flag.create' : 'flag.update', args, { success: editing === 'new' ? 'Flag created' : 'Flag saved' })) setEditing(null);
      }}
      footer={<>
        {editing && editing !== 'new' && adminCan(role, 'flag.delete') && <button type="button" className="button danger adm-foot-start" onClick={() => { setRemoving(editing); setEditing(null); }}>Delete</button>}
        <button type="button" className="button" onClick={() => setEditing(null)}>Cancel</button>
        <button type="submit" className="button primary" disabled={!!busy}>{busy ? 'Saving…' : 'Save flag'}</button>
      </>}>
      {editing !== null && <>
        <Field label="Name"><input name="name" required minLength={2} maxLength={80} defaultValue={editing === 'new' ? '' : editing.name} placeholder="Parent mobile app"/></Field>
        <Field label="Key" hint={editing === 'new' ? 'Lowercase letters, numbers, dots, dashes and underscores. Cannot change later.' : 'Keys cannot change.'}>
          <input name="key" required={editing === 'new'} disabled={editing !== 'new'} pattern="[a-z][a-z0-9_.\-]{1,47}" maxLength={48}
            defaultValue={editing === 'new' ? '' : editing.key} placeholder="family.mobile_app" className="adm-mono"/></Field>
        <Field label="Description"><textarea name="description" maxLength={400} defaultValue={editing === 'new' ? '' : editing.description}/></Field>
        <label className="adm-check-row"><input type="checkbox" name="default" defaultChecked={editing !== 'new' && editing.defaultEnabled}/>On by default for every school</label>
      </>}
    </Sheet>
    <ConfirmSheet open={!!removing} onClose={() => setRemoving(null)} title={'Delete ' + (removing?.name ?? 'flag') + '?'} tone="danger" confirmLabel="Delete flag"
      description="Removes the flag, its plan settings and every school override. Code that checks it will read it as off." busy={!!busy} error={error}
      onConfirm={async () => { if (removing && await run('flag.delete', { key: removing.key }, { success: 'Flag deleted' })) setRemoving(null); }}/>
  </div>;
}
