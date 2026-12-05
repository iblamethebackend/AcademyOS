'use client';

import { AlertTriangle, CheckCircle2, Info, Lock, OctagonAlert, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AnnouncementSeverity } from '../lib/types';
import './tenant-banner.css';

/*
 * Platform announcements and the trial notice inside school workspaces. Rendered as a quiet
 * floating stack so it never shifts the school's own layout. Dismissals are remembered per browser.
 */

export type BannerItem = { id: string; title: string; body: string; severity: AnnouncementSeverity; dismissible: boolean; startsAt: string };

const storageKey = 'academyos.dismissed-announcements';
const changeEvent = 'academyos-announcements-change';
function readDismissed() { try { return localStorage.getItem(storageKey) ?? '[]'; } catch { return '[]'; } }
function subscribe(callback: () => void) {
  window.addEventListener(changeEvent, callback);
  window.addEventListener('storage', callback);
  return () => { window.removeEventListener(changeEvent, callback); window.removeEventListener('storage', callback); };
}
function dismiss(id: string) {
  try {
    const list = JSON.parse(readDismissed()) as string[];
    localStorage.setItem(storageKey, JSON.stringify([...list.filter(item => item !== id), id].slice(-50)));
  } catch { /* Private mode: the banner simply stays. */ }
  window.dispatchEvent(new Event(changeEvent));
}

const icons = { info: Info, success: CheckCircle2, warning: AlertTriangle, critical: OctagonAlert };

export function TenantAnnouncementBanner({ item, preview = false, onDismiss }: { item: BannerItem; preview?: boolean; onDismiss?: () => void }) {
  const Icon = icons[item.severity] ?? Info;
  return <div className="aos-banner" data-severity={item.severity} data-preview={preview || undefined} role={preview ? undefined : item.severity === 'critical' ? 'alert' : 'status'}>
    <Icon className="aos-banner-icon" size={18} aria-hidden="true"/>
    <div className="aos-banner-text"><strong>{item.title}</strong>{item.body && <p>{item.body}</p>}</div>
    {item.dismissible && <button type="button" className="aos-banner-close" aria-label={'Dismiss ' + item.title} disabled={preview} onClick={onDismiss}><X size={15}/></button>}
  </div>;
}

export function TenantNotices({ announcements, trial }: { announcements: BannerItem[]; trial?: { title: string; body: string } | null }) {
  const raw = useSyncExternalStore(subscribe, readDismissed, () => '[]');
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  let dismissed: string[] = [];
  try { dismissed = JSON.parse(raw); } catch { dismissed = []; }
  const visible = announcements.filter(item => !item.dismissible || !dismissed.includes(item.id)).slice(0, 3);
  if (!ready || (!visible.length && !trial)) return null;
  return <aside className="aos-banner-stack" aria-label="Notices from AcademyOS">
    {trial && <div className="aos-banner" data-severity="warning" role="status">
      <Lock className="aos-banner-icon" size={18} aria-hidden="true"/>
      <div className="aos-banner-text"><strong>{trial.title}</strong><p>{trial.body}</p></div>
    </div>}
    {visible.map(item => <TenantAnnouncementBanner key={item.id} item={item} onDismiss={() => dismiss(item.id)}/>)}
  </aside>;
}
