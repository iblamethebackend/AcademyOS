'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/*
 * Two quiet chart forms for the console, built to the dataviz mark specs:
 * 2px lines, a ~10% area wash, 8px end markers with a 2px surface ring, hairline solid grid,
 * columns capped at 24px with a 4px rounded data end, a crosshair/tooltip layer and a
 * screen-reader table. Single series, so the section title names it and no legend box is drawn.
 */

type Point = { label: string; value: number };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(value: number) {
  if (value <= 0) return 4;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const step = [1, 2, 2.5, 5, 10].find(s => s * exp * 4 >= value) ?? 10;
  return step * exp * 4;
}

const monthLabel = (month: string) => new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' });
const monthLong = (month: string) => new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

function DataTableFallback({ caption, points, format }: { caption: string; points: Point[]; format: (value: number) => string }) {
  return <table className="app-sr-only"><caption>{caption}</caption><thead><tr><th>Month</th><th>Value</th></tr></thead>
    <tbody>{points.map(point => <tr key={point.label}><td>{monthLong(point.label)}</td><td>{format(point.value)}</td></tr>)}</tbody></table>;
}

export function TrendChart({ points, format, tick, caption, height = 220 }: {
  points: Point[]; format: (value: number) => string; tick: (value: number) => string; caption: string; height?: number;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const pad = { top: 16, right: 18, bottom: 26, left: 40 };
  const innerW = Math.max(0, width - pad.left - pad.right), innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...points.map(p => p.value), 0));
  const x = (i: number) => pad.left + (points.length > 1 ? (i / (points.length - 1)) * innerW : innerW / 2);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const line = points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.value).toFixed(1)).join(' ');
  const area = points.length ? line + ` L${x(points.length - 1).toFixed(1)} ${pad.top + innerH} L${x(0).toFixed(1)} ${pad.top + innerH} Z` : '';
  const ticks = [0, 1, 2, 3, 4].map(step => (max / 4) * step);
  const last = points.length - 1;
  const active = hover ?? null;

  function pick(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / Math.max(1, box.width);
    setHover(Math.max(0, Math.min(last, Math.round(ratio * last))));
  }
  function keys(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'ArrowRight') { setHover(value => Math.min(last, (value ?? -1) + 1)); event.preventDefault(); }
    if (event.key === 'ArrowLeft') { setHover(value => Math.max(0, (value ?? last + 1) - 1)); event.preventDefault(); }
  }

  return <div className="adm-chart" ref={ref}>
    {width > 0 && <svg width={width} height={height} role="img" aria-labelledby={id} tabIndex={0} onKeyDown={keys} onBlur={() => setHover(null)}>
      <title id={id}>{caption}</title>
      {ticks.map(value => <g key={value} className="adm-chart-grid">
        <line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)}/>
        <text x={pad.left - 8} y={y(value)} dy="0.32em" textAnchor="end">{tick(value)}</text>
      </g>)}
      {points.map((p, i) => (i % (width < 480 ? 3 : 2) === (last % (width < 480 ? 3 : 2)) || i === last)
        && <text key={p.label} className="adm-chart-axis" x={x(i)} y={height - 6} textAnchor={i === last ? 'end' : 'middle'}>{monthLabel(p.label)}</text>)}
      <path className="adm-chart-area" d={area}/>
      <path className="adm-chart-line" d={line}/>
      {active !== null && <line className="adm-chart-cross" x1={x(active)} x2={x(active)} y1={pad.top} y2={pad.top + innerH}/>}
      {points.length > 0 && <circle className="adm-chart-dot" cx={x(active ?? last)} cy={y(points[active ?? last].value)} r={4}/>}
      {points.length > 0 && active === null && <text className="adm-chart-endlabel" x={x(last) - 8} y={y(points[last].value) - 12} textAnchor="end">{format(points[last].value)}</text>}
      <rect x={pad.left} y={pad.top} width={innerW} height={innerH} fill="transparent" onPointerMove={pick} onPointerLeave={() => setHover(null)}/>
    </svg>}
    {active !== null && width > 0 && <div className="adm-chart-tip" style={{ left: Math.min(Math.max(x(active), 70), width - 70), top: y(points[active].value) - 12 }}>
      <strong>{format(points[active].value)}</strong><span>{monthLong(points[active].label)}</span>
    </div>}
    <DataTableFallback caption={caption} points={points} format={format}/>
  </div>;
}

export function ColumnChart({ points, format, tick, caption, height = 200 }: {
  points: Point[]; format: (value: number) => string; tick: (value: number) => string; caption: string; height?: number;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const pad = { top: 14, right: 8, bottom: 26, left: 44 };
  const innerW = Math.max(0, width - pad.left - pad.right), innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...points.map(p => p.value), 0));
  const band = points.length ? innerW / points.length : 0;
  const barW = Math.min(24, Math.max(6, band - 10));
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const ticks = [0, 1, 2, 3, 4].map(step => (max / 4) * step);
  const bar = (i: number, value: number) => {
    const left = pad.left + band * i + (band - barW) / 2, top = y(value), bottom = pad.top + innerH;
    const h = bottom - top, r = Math.min(4, h, barW / 2);
    if (h <= 0) return '';
    return `M${left} ${bottom} L${left} ${top + r} Q${left} ${top} ${left + r} ${top} L${left + barW - r} ${top} Q${left + barW} ${top} ${left + barW} ${top + r} L${left + barW} ${bottom} Z`;
  };
  return <div className="adm-chart" ref={ref}>
    {width > 0 && <svg width={width} height={height} role="img" aria-labelledby={id}>
      <title id={id}>{caption}</title>
      {ticks.map(value => <g key={value} className="adm-chart-grid">
        <line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)}/>
        <text x={pad.left - 8} y={y(value)} dy="0.32em" textAnchor="end">{tick(value)}</text>
      </g>)}
      {points.map((p, i) => <g key={p.label}>
        <path className="adm-chart-bar" data-active={hover === i || undefined} d={bar(i, p.value)}/>
        {(i % (width < 480 ? 3 : 2) === ((points.length - 1) % (width < 480 ? 3 : 2))) && <text className="adm-chart-axis" x={pad.left + band * i + band / 2} y={height - 6} textAnchor="middle">{monthLabel(p.label)}</text>}
        <rect x={pad.left + band * i} y={pad.top} width={band} height={innerH} fill="transparent" tabIndex={0} aria-label={monthLong(p.label) + ': ' + format(p.value)}
          onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}/>
      </g>)}
    </svg>}
    {hover !== null && width > 0 && <div className="adm-chart-tip" style={{ left: Math.min(Math.max(pad.left + band * hover + band / 2, 70), width - 70), top: y(points[hover].value) - 12 }}>
      <strong>{format(points[hover].value)}</strong><span>{monthLong(points[hover].label)}</span>
    </div>}
    <DataTableFallback caption={caption} points={points} format={format}/>
  </div>;
}
