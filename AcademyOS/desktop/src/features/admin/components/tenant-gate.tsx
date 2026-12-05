import type { ReactNode } from 'react';
import { DemoSignOut } from '@/features/account/components/demo-session-gate';
import { EntryScene, EntryWindow } from '@/shared/ui/mac-entry';
import { billingContact, tenantAccess, type TenantAccess } from '../server/tenant-access';
import { formatDate } from '../lib/format';
import { TenantNotices } from './tenant-banner';
import '@/features/account/styles/account-signup.css';
import '@/features/account/components/account-home.css';
import './tenant-banner.css';

export type TenantAudience = 'owner' | 'staff' | 'family';

/**
 * Wraps every school workspace shell (owner, staff, teacher, director, family).
 * Suspended or cancelled schools get a full-screen notice instead of the workspace;
 * otherwise live platform announcements and the trial-ended notice float above it.
 */
export async function TenantGate({ workspaceId, audience, children }: { workspaceId: string | null | undefined; audience: TenantAudience; children: ReactNode }) {
  const access = await tenantAccess(workspaceId);
  if (access.blocked) return <WorkspaceSuspended access={access} audience={audience}/>;
  const trial = access.trialExpired ? audience === 'owner'
    ? { title: 'Your free trial has ended', body: 'The workspace is read-only. Contact AcademyOS billing to choose a plan and keep making changes.' }
    : { title: 'This workspace is read-only', body: 'Your school’s AcademyOS trial has ended. Ask your school administrator to choose a plan.' } : null;
  return <>{children}<TenantNotices announcements={access.announcements} trial={trial}/></>;
}

/** Families can belong to several schools: lock the portal only when every linked school is suspended. */
export async function FamilyTenantGate({ workspaceIds, children }: { workspaceIds: string[]; children: ReactNode }) {
  const unique = [...new Set(workspaceIds)];
  if (!unique.length) return <>{children}</>;
  const states = await Promise.all(unique.map(id => tenantAccess(id)));
  const open = states.filter(state => !state.blocked);
  if (!open.length) return <WorkspaceSuspended access={states[0]} audience="family"/>;
  const seen = new Set<string>();
  const announcements = open.flatMap(state => state.announcements).filter(item => !seen.has(item.id) && !!seen.add(item.id));
  return <>{children}<TenantNotices announcements={announcements}/></>;
}

export function WorkspaceSuspended({ access, audience }: { access: TenantAccess; audience: TenantAudience }) {
  const cancelled = access.status === 'cancelled';
  return <EntryScene className="account-home aos-suspended" menuEnd={<DemoSignOut/>}>
    <main className="mac-entry-stage" id="main">
      <EntryWindow title="Workspace unavailable" size="sm">
        <section className="account-signup-form account-join" data-ui="mac" aria-labelledby="workspace-suspended-title" data-workspace-suspended>
          <h1 id="workspace-suspended-title">{cancelled ? 'This school workspace is closed' : 'This school workspace is suspended'}</h1>
          {audience === 'owner' ? <>
            <p>Your school’s AcademyOS access is paused, so staff and families can’t sign in either. Your data is safe and nothing has been deleted{access.deletionScheduledFor ? ' yet' : ''}.</p>
            {access.reason && <p className="aos-suspended-reason">{access.reason}</p>}
            {access.deletionScheduledFor && <p>Data is scheduled for deletion on {formatDate(access.deletionScheduledFor)} unless the account is restored.</p>}
            <p>{billingContact.email ? <>Contact AcademyOS billing at <a href={billingContact.href}>{billingContact.email}</a> to restore access.</>
              : 'Contact AcademyOS billing to restore access.'}</p>
            <div className="aos-suspended-actions">
              <a className="account-signup-submit" href={billingContact.href}>Contact billing</a>
            </div>
          </> : <>
            <p>{audience === 'family'
              ? 'Your school’s AcademyOS portal is temporarily unavailable. Contact the school office if you need anything urgently.'
              : 'Your school’s AcademyOS workspace is temporarily unavailable. Your school administrator has been told how to restore it.'}</p>
          </>}
        </section>
      </EntryWindow>
    </main>
  </EntryScene>;
}
