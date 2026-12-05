'use client';

import {GooeySearch} from '@/shared/ui/gooey-search';
import {csvDocument} from '@/shared/lib/csv';
import {useState} from 'react';
import type {WorkPanel} from './model';

type Props = {panel: WorkPanel; inspect: (title: string, lines: string[]) => void; notify?: (message: string) => void};

/** Sample data uses ALL-CAPS labels; macOS uses sentence case. */
export function sentenceCase(value: string) {
  return /[a-z]/.test(value) || !/[A-Z]{2}/.test(value) ? value : value.toLowerCase().replace(/(^|[/·]\s*)(\p{L})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase());
}
export type AccessStatus = {label: string; description: string; verified: boolean};

function Status({value}: {value?:string}) {
  const success = ['Email verified','Complete','In session','Covered','Delivered','On schedule','Departed','Published','Available'];
  const warning = ['Review','Uncovered','Up next','2 days overdue','8 min delay','In review','Travel check','Consent review','Booking review','Review due'];
  const tone = value === 'Restricted' ? 'restricted' : success.includes(value || '') ? 'success' : warning.includes(value || '') ? 'warning' : 'neutral';
  return <em data-tone={tone}>{value}</em>;
}

function exportRows(columns: string[], rows: string[][]) {
  const csv = csvDocument([columns, ...rows], {guardFormulas: false, trailingNewline: false});
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'academyos-illustrative-records.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Records({panel, inspect, notify}: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const rows = panel.rows.filter(row => row.join(' ').toLowerCase().includes(search.toLowerCase()) && (!filter || row[2] === filter));
  const table = panel.kind === 'table';
  const canFilter = table && !panel.badge;
  return <>
    {panel.context && <p className="rd-context">{panel.context}</p>}
    {canFilter && <div className="rd-tools">
      <GooeySearch aria-label="Search this view" placeholder="Search this view" value={search} onChange={e => setSearch(e.target.value)}/>
      <button type="button" className="button small-button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{filter ? 'Filters · 1' : 'Filters'}</button>
      {showFilters && <select aria-label={panel.columns[2]} value={filter} onChange={e => setFilter(e.target.value)}><option value="">All {panel.columns[2].toLowerCase()}</option>{[...new Set(panel.rows.map(row => row[2]))].map(value => <option key={value}>{value}</option>)}</select>}
      <button type="button" className="button small-button" onClick={() => { exportRows(panel.columns, rows); notify?.('Exported ' + rows.length + ' illustrative ' + (rows.length === 1 ? 'record' : 'records') + ' as CSV.'); }}>Export</button>
    </div>}
    <div className="rd-table-scroll"><table data-kind={panel.kind}>
      <thead><tr>{panel.columns.map((col,i) => <th key={i} scope="col">{sentenceCase(col) || (panel.kind === 'matrix' ? 'Grade' : 'Period')}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row[0]}>{row.map((cell,i) => <td key={i}>
        {i === 0 && table ? <button type="button" onClick={() => inspect(cell, row.slice(1).map((v,j) => sentenceCase(panel.columns[j+1]) + ' · ' + v))}>{cell}</button>
          : panel.kind === 'matrix' && i > 0 ? <span className="rd-cell" data-low={parseInt(cell) < 80}>{cell}</span> : cell}
      </td>)}</tr>)}</tbody>
    </table></div>
    {!rows.length && <p className="rd-context" role="status">No matching records. Clear the search or filter to see every sample record.</p>}
    <small>{search || filter ? rows.length + ' matching records' : panel.note}</small>
  </>;
}

export function DashboardWorkPanel({panel, inspect, notify, accessStatus}: Props & {accessStatus?: AccessStatus}) {
  const [barcode, setBarcode] = useState('');
  const status = accessStatus ?? (panel.note.startsWith('Email verified · ') ? {
    label: 'Email verified', description: panel.note.slice('Email verified · '.length), verified: true,
  } : undefined);
  let content;
  if (panel.columns.length) content = <Records panel={panel} inspect={inspect} notify={notify}/>;
  else if (panel.kind === 'board' || panel.kind === 'cards') content = <div className="rd-lanes" data-kind={panel.kind}>{panel.rows.map(([heading,...items]) => <section key={heading}><h3>{sentenceCase(heading)}</h3>
    {panel.kind === 'board' ? items.map(item => <button type="button" className="rd-ticket" key={item} onClick={() => inspect(item.split('\n')[0],item.split('\n').slice(1))}>{item}</button>) :
      <><h4>{items[0]}</h4><p>{items.slice(1,-1).join('\n')}</p><button type="button" className="rd-link" onClick={() => inspect(items.at(-1)!,items.slice(0,-1))}>{items.at(-1)}</button></>}
    </section>)}</div>;
  else if (panel.kind === 'message') content = <article className="rd-message">{panel.rows[0].map((line,i) => i===2 ? <h3 key={i}>{line}</h3> : <p key={i}>{sentenceCase(line)}</p>)}</article>;
  else content = <>
    {panel.kind === 'library' ? <form className="rd-barcode" onSubmit={e => {e.preventDefault(); const code = barcode.trim(); if (!code) return; const row = panel.rows.find(r => r[1].toLowerCase().includes(code.toLowerCase())); inspect(code.toUpperCase(), row || ['No matching copy in this illustrative catalog.', 'Try BK-1048, BK-0821 or BK-1190.']);}}>
      <label>Scan or enter copy barcode<input required value={barcode} placeholder="BK-1048" onChange={e=>setBarcode(e.target.value)}/></label><button type="submit">Search copy</button>
    </form> : panel.context && <p className="rd-context">{panel.context}</p>}
    <div className="rd-schedule">{panel.rows.map(row => <button type="button" key={row.slice(0,2).join(':')} onClick={() => inspect(row[1] || row[0],row)}>
      {panel.kind === 'routes' ? <><span><strong>{row[0]}</strong><small>{row[1]}</small></span><span className="rd-stops" aria-label="Origin to campus"><i/><i/><i/><i/><i/></span><Status value={row[2]}/></> :
       panel.kind === 'library' ? <><span><strong>{row[0]}</strong><small>{row[1]}</small></span><Status value={row[2]}/></> :
       <><span className="rd-time">{row[0]}</span><span><strong>{row[1]}</strong><small>{row.slice(2,-1).join('\n')}</small></span><Status value={row.at(-1)}/></>}
    </button>)}</div>
  </>;
  return <section className="rd-panel" id="dashboard-work"><header><h2>{panel.title}</h2>{panel.badge ? <Status value={panel.badge}/> : panel.kind === 'table' && <button type="button" className="rd-link" onClick={()=>inspect(panel.title,panel.rows.map(row=>row.join(' · ')))}>View all ↗</button>}</header>
    <div className="rd-panel-body">{content}{status ? <div className="rd-access-status">
      <em data-tone={status.verified ? 'success' : 'neutral'}>{status.label}</em>
      <span>{status.description}</span>
    </div> : !panel.columns.length && panel.note && <small>{panel.note}</small>}</div>
  </section>;
}
