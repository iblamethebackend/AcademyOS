'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import {
  cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type FormEvent, type ReactElement, type ReactNode,
} from 'react';
import { AppEmpty, AppToast } from '@/components/ui/workspace-data';
import { formatDate, relativeTime, type Tone } from '../lib/format';
import type { AdminAction } from '../lib/permissions';

/* Toasts ---------------------------------------------------------------------------------- */

const ToastContext = createContext<(message: string) => void>(() => {});
export function AdminToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string>();
  const [serial, setSerial] = useState(0);
  const notify = useCallback((text: string) => { setMessage(text); setSerial(value => value + 1); }, []);
  return <ToastContext.Provider value={notify}>
    {children}
    <AppToast key={serial} message={message} onDone={() => setMessage(undefined)}/>
  </ToastContext.Provider>;
}
export const useToast = () => useContext(ToastContext);

/* Mutations ------------------------------------------------------------------------------- */

/** POSTs one audited admin action, refreshes server data and confirms with a toast. */
export function useAdminAction() {
  const router = useRouter();
  const notify = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const run = useCallback(async <T = Record<string, unknown>>(action: AdminAction, args: Record<string, unknown>, options: { success?: string; refresh?: boolean } = {}) => {
    setBusy(action); setError('');
    try {
      const response = await fetch('/api/admin/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, args }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The change could not be saved.');
      if (options.refresh !== false) router.refresh();
      if (options.success) notify(options.success);
      return (data.result ?? {}) as T;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The change could not be saved.');
      return null;
    } finally {
      setBusy(null);
    }
  }, [router, notify]);
  return { run, busy, error, setError };
}

/* Badges, keys, meters -------------------------------------------------------------------- */

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className="adm-badge" data-tone={tone}>{children}</span>;
}

export function Monogram({ name, color }: { name: string; color?: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2)).toUpperCase();
  return <span className="adm-monogram" aria-hidden="true" style={color && /^#[0-9a-f]{6}$/i.test(color) ? { ['--mono' as string]: color } : undefined}>{initials}</span>;
}

/** Relative time ("3 min ago"). The text can differ by a minute between server and browser, so it is hydration-tolerant. */
export function Ago({ value, prefix = '' }: { value: string | null | undefined; prefix?: string }) {
  return <time dateTime={value ?? undefined} title={formatDate(value, true) || undefined} suppressHydrationWarning>{prefix + relativeTime(value)}</time>;
}

export function KeyValues({ items }: { items: [ReactNode, ReactNode][] }) {
  return <dl className="adm-kv">{items.map(([key, value], index) => <div key={index}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
}

/** Usage against a plan limit. The fill carries severity; the track is a lighter step of the same hue. */
export function Meter({ label, used, limit, unit = '' }: { label: string; used: number; limit: number | null; unit?: string }) {
  const ratio = limit ? used / limit : 0;
  const tone = !limit ? 'neutral' : ratio > 1 ? 'critical' : ratio >= 0.8 ? 'warning' : 'accent';
  return <div className="adm-meter" data-tone={tone}>
    <div className="adm-meter-head"><span>{label}</span>
      <strong>{used.toLocaleString('en-IN')}{unit}<small>{limit == null ? ' · unlimited' : ' of ' + limit.toLocaleString('en-IN') + unit}</small></strong></div>
    <div className="adm-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit ?? used} aria-valuenow={used}>
      <i style={{ width: limit ? Math.min(100, ratio * 100) + '%' : '0%' }}/>
    </div>
  </div>;
}

/* Sheets and confirms --------------------------------------------------------------------- */

/** Side sheet on a native modal dialog: focus trap, Escape and backdrop for free. */
export function Sheet({ open, onClose, title, description, children, footer, onSubmit, size = 'md', busy = false, error }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void; size?: 'md' | 'lg'; busy?: boolean; error?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const body = <>
    <header className="adm-sheet-head">
      <div><h2 id={titleId}>{title}</h2>{description && <p>{description}</p>}</div>
      <button type="button" className="icon-button adm-sheet-close" aria-label="Close" onClick={onClose}><X size={17}/></button>
    </header>
    <div className="adm-sheet-body">{children}</div>
    {error && <p className="adm-form-error" role="alert">{error}</p>}
    {footer && <footer className="adm-sheet-foot" aria-busy={busy}>{footer}</footer>}
  </>;
  return <dialog ref={ref} className="adm-sheet" data-size={size} aria-labelledby={titleId}
    onClose={onClose} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    {open && (onSubmit ? <form className="adm-sheet-inner" onSubmit={event => { event.preventDefault(); onSubmit(event); }}>{body}</form>
      : <div className="adm-sheet-inner">{body}</div>)}
  </dialog>;
}

export function ConfirmSheet({ open, onClose, title, description, confirmLabel, tone = 'primary', busy, error, onConfirm, children }: {
  open: boolean; onClose: () => void; title: string; description: ReactNode; confirmLabel: string; tone?: 'primary' | 'danger';
  busy?: boolean; error?: string; onConfirm: (form: FormData) => void; children?: ReactNode;
}) {
  return <Sheet open={open} onClose={onClose} title={title} description={description} busy={busy} error={error}
    onSubmit={event => onConfirm(new FormData(event.currentTarget))}
    footer={<><button type="button" className="button" onClick={onClose}>Cancel</button>
      <button type="submit" className={tone === 'danger' ? 'button primary adm-danger' : 'button primary'} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button></>}>
    {children}
  </Sheet>;
}

/** Label above the control, hint below it and announced as its description (not part of its name). */
export function Field({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  const id = useId();
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, { id, 'aria-describedby': hint ? id + '-hint' : undefined })
    : children;
  return <div className="field adm-field" data-wide={wide || undefined}>
    <label htmlFor={id}>{label}</label>{control}{hint && <small id={id + '-hint'}>{hint}</small>}
  </div>;
}

/* Data table ------------------------------------------------------------------------------ */

export type Column<T> = {
  key: string; label: string; render: (row: T) => ReactNode; sort?: (row: T) => string | number | null;
  align?: 'start' | 'end'; width?: string; primary?: boolean;
};
export type TableFilter<T> = { id: string; label: string; options: { value: string; label: string }[]; test: (row: T, value: string) => boolean };

export function DataTable<T>({ rows, columns, rowKey, search, searchLabel = 'Search', filters = [], pageSize = 25, defaultSort,
  rowHref, empty, toolbarEnd, label, initialQuery = '', initialFilters = {} }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; search?: (row: T) => string; searchLabel?: string;
  filters?: TableFilter<T>[]; pageSize?: number; defaultSort?: { key: string; dir: 'asc' | 'desc' };
  rowHref?: (row: T) => string; empty?: ReactNode; toolbarEnd?: ReactNode; label: string; initialQuery?: string; initialFilters?: Record<string, string>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState<Record<string, string>>(initialFilters);
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let list = rows.filter(row => (!needle || !search || search(row).toLowerCase().includes(needle))
      && filters.every(filter => !active[filter.id] || filter.test(row, active[filter.id])));
    const column = sort && columns.find(item => item.key === sort.key);
    if (column?.sort) {
      const read = column.sort;
      list = [...list].sort((a, b) => {
        const x = read(a), y = read(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true });
        return sort!.dir === 'asc' ? order : -order;
      });
    }
    return list;
  }, [rows, query, active, sort, columns, filters, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);
  const narrowed = !!query || Object.values(active).some(Boolean);

  return <div className="adm-table-wrap">
    {(search || filters.length > 0 || toolbarEnd) && <div className="app-toolbar adm-toolbar">
      {search && <label className="search-input adm-search"><Search size={15} aria-hidden="true"/>
        <span className="app-sr-only">{searchLabel}</span>
        <input type="search" value={query} placeholder={searchLabel} data-search-field onChange={event => { setQuery(event.target.value); setPage(0); }}/>
      </label>}
      {filters.map(filter => <label key={filter.id} className="adm-filter"><span className="app-sr-only">{filter.label}</span>
        <select value={active[filter.id] ?? ''} onChange={event => { setActive(value => ({ ...value, [filter.id]: event.target.value })); setPage(0); }}>
          <option value="">{filter.label}</option>
          {filter.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>)}
      {narrowed && <button type="button" className="text-button" onClick={() => { setQuery(''); setActive({}); setPage(0); }}>Clear</button>}
      <span className="adm-toolbar-count">{filtered.length.toLocaleString('en-IN')} {filtered.length === 1 ? 'result' : 'results'}</span>
      {toolbarEnd && <div className="adm-toolbar-end">{toolbarEnd}</div>}
    </div>}
    {visible.length ? <div className="adm-table-scroll">
      <table className="adm-table" aria-label={label}>
        <thead><tr>{columns.map(column => {
          const sorted = sort?.key === column.key ? sort.dir : undefined;
          return <th key={column.key} scope="col" data-align={column.align} style={column.width ? { width: column.width } : undefined}
            aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}>
            {column.sort ? <button type="button" className="adm-sort" onClick={() => setSort(value => value?.key === column.key
              ? { key: column.key, dir: value.dir === 'asc' ? 'desc' : 'asc' } : { key: column.key, dir: 'asc' })}>
              {column.label}{sorted === 'asc' ? <ArrowUp size={12}/> : sorted === 'desc' ? <ArrowDown size={12}/> : <i className="adm-sort-idle"/>}
            </button> : column.label}
          </th>;
        })}</tr></thead>
        <tbody>{visible.map(row => {
          const href = rowHref?.(row);
          return <tr key={rowKey(row)} data-link={href ? true : undefined} onClick={href ? event => {
            if ((event.target as HTMLElement).closest('a,button,input,select,textarea,label')) return;
            router.push(href);
          } : undefined}>
            {columns.map(column => <td key={column.key} data-label={column.label} data-align={column.align} data-primary={column.primary || undefined}>
              {column.primary && href ? <Link href={href} className="adm-row-link">{column.render(row)}</Link> : column.render(row)}
            </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div> : <div className="adm-table-empty">{narrowed
      ? <AppEmpty icon={Search} title="No matches" compact action={<button type="button" className="button" onClick={() => { setQuery(''); setActive({}); }}>Clear filters</button>}>Try a different search or filter.</AppEmpty>
      : empty}</div>}
    {pages > 1 && <nav className="adm-pagination" aria-label={label + ' pages'}>
      <span>{(current * pageSize + 1).toLocaleString('en-IN')}-{Math.min(filtered.length, current * pageSize + pageSize).toLocaleString('en-IN')} of {filtered.length.toLocaleString('en-IN')}</span>
      <button type="button" className="icon-button" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/></button>
      <button type="button" className="icon-button" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}><ChevronRight size={16}/></button>
    </nav>}
  </div>;
}

/* Segmented tabs (query-string driven) ---------------------------------------------------- */

export function Segmented({ items, label }: { items: { href: string; label: string; current: boolean; count?: number }[]; label: string }) {
  return <nav className="adm-segmented" aria-label={label}>
    {items.map(item => <Link key={item.href} href={item.href} scroll={false} aria-current={item.current ? 'page' : undefined}>
      {item.label}{item.count !== undefined && <small>{item.count}</small>}
    </Link>)}
  </nav>;
}

export function ReadOnlyNote({ children = 'Your role can view this screen but not change it.' }: { children?: ReactNode }) {
  return <p className="adm-readonly">{children}</p>;
}
