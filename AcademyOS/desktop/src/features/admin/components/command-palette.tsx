'use client';

import { useRouter } from 'next/navigation';
import { ArrowRight, Building2, CornerDownLeft, Plus, Search, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { adminCan } from '../lib/permissions';
import { tenantStatusMeta } from '../lib/format';
import type { AdminRole, TenantStatus } from '../lib/types';

type Item = { id: string; group: string; label: string; detail?: string; href: string; kind: 'school' | 'user' | 'page' | 'action' };

const pages: Item[] = [
  ['Overview', '/admin'], ['Schools', '/admin/tenants'], ['Plans', '/admin/plans'], ['Subscriptions', '/admin/subscriptions'],
  ['Invoices', '/admin/invoices'], ['Feature flags', '/admin/flags'], ['Announcements', '/admin/announcements'], ['Users', '/admin/users'],
  ['Admin team', '/admin/team'], ['Support', '/admin/support'], ['Audit log', '/admin/audit'], ['System health', '/admin/system'],
].map(([label, href]) => ({ id: 'page:' + href, group: 'Go to', label, href, kind: 'page' as const }));

const actions: (Item & { action: string })[] = [
  { id: 'a:plan', group: 'Actions', label: 'Create a plan', href: '/admin/plans?new=1', kind: 'action', action: 'plan.create' },
  { id: 'a:invoice', group: 'Actions', label: 'Draft an invoice', href: '/admin/invoices?new=1', kind: 'action', action: 'invoice.create' },
  { id: 'a:announce', group: 'Actions', label: 'Publish an announcement', href: '/admin/announcements?new=1', kind: 'action', action: 'announcement.create' },
  { id: 'a:flag', group: 'Actions', label: 'Create a feature flag', href: '/admin/flags?new=1', kind: 'action', action: 'flag.create' },
  { id: 'a:admin', group: 'Actions', label: 'Invite an admin', href: '/admin/team?new=1', kind: 'action', action: 'admin.invite' },
  { id: 'a:ticket', group: 'Actions', label: 'Open a support ticket', href: '/admin/support?new=1', kind: 'action', action: 'ticket.create' },
  { id: 'a:overdue', group: 'Actions', label: 'Review overdue invoices', href: '/admin/invoices?status=overdue', kind: 'action', action: '' },
];

export function CommandPalette({ open, onClose, role }: { open: boolean; onClose: () => void; role: AdminRole }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<{ schools: { id: string; name: string; slug: string; status: TenantStatus; owner: string }[]; users: { id: string; email: string; name: string }[] }>({ schools: [], users: [] });
  const [cursor, setCursor] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) { node.showModal(); setQuery(''); setCursor(0); requestAnimationFrame(() => input.current?.focus()); }
    if (!open && node.open) node.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch('/api/admin/search?q=' + encodeURIComponent(query.trim()), { signal: controller.signal, cache: 'no-store' });
        if (response.ok) setRemote(await response.json());
      } catch { /* Keep the last results while offline. */ }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, query ? 140 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, open]);

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const match = (item: Item) => !needle || item.label.toLowerCase().includes(needle);
    return [
      ...remote.schools.map(school => ({ id: 'school:' + school.id, group: 'Schools', label: school.name,
        detail: tenantStatusMeta[school.status]?.label + (school.owner ? ' · ' + school.owner : ''), href: '/admin/tenants/' + school.id, kind: 'school' as const })),
      ...remote.users.map(user => ({ id: 'user:' + user.id, group: 'Accounts', label: user.email, detail: user.name, href: '/admin/users?q=' + encodeURIComponent(user.email), kind: 'user' as const })),
      ...actions.filter(item => (!item.action || adminCan(role, item.action)) && match(item)),
      ...pages.filter(match),
    ];
  }, [remote, query, role]);

  function go(item: Item | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }

  let lastGroup = '';
  return <dialog ref={dialog} className="adm-palette" aria-label="Command palette" onClose={onClose}
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    {open && <div className="adm-palette-inner">
      <label className="adm-palette-search"><Search size={17} aria-hidden="true"/>
        <span className="app-sr-only">Search the console</span>
        <input ref={input} value={query} placeholder="Search schools, accounts and actions" role="combobox" aria-expanded="true"
          aria-controls="adm-palette-list" aria-activedescendant={items[cursor] ? 'adm-opt-' + cursor : undefined} autoComplete="off" spellCheck={false}
          onChange={event => { setQuery(event.target.value); setCursor(0); }}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { setCursor(value => Math.min(items.length - 1, value + 1)); event.preventDefault(); }
            if (event.key === 'ArrowUp') { setCursor(value => Math.max(0, value - 1)); event.preventDefault(); }
            if (event.key === 'Enter') { go(items[cursor]); event.preventDefault(); }
          }}/>
        {loading && <span className="adm-palette-spinner" aria-hidden="true"/>}
        <kbd>Esc</kbd>
      </label>
      <ul id="adm-palette-list" role="listbox" className="adm-palette-list" aria-label="Results">
        {items.length === 0 && <li className="adm-palette-empty">No matches for “{query}”.</li>}
        {items.map((item, index) => {
          const header = item.group !== lastGroup ? item.group : '';
          lastGroup = item.group;
          const Icon = item.kind === 'school' ? Building2 : item.kind === 'user' ? UserRound : item.kind === 'action' ? Plus : ArrowRight;
          return <li key={item.id} role="presentation">
            {header && <span className="adm-palette-group" role="presentation">{header}</span>}
            <button type="button" id={'adm-opt-' + index} role="option" aria-selected={index === cursor} data-active={index === cursor || undefined}
              onMouseMove={() => setCursor(index)} onClick={() => go(item)} tabIndex={-1}>
              <Icon size={16} aria-hidden="true"/><span><strong>{item.label}</strong>{item.detail && <small>{item.detail}</small>}</span>
              {index === cursor && <CornerDownLeft size={14} aria-hidden="true" className="adm-palette-enter"/>}
            </button>
          </li>;
        })}
      </ul>
    </div>}
  </dialog>;
}
