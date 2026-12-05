'use client';

import {useEffect,useRef,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {anyChange,changeMatches,configChange,emitWorkspaceChange,onChangeFeedPoke,onWorkspaceChange} from '@/shared/lib/change-feed';

const interval = 5000, maxBackoff = 60000;

/**
 * Polls this school's change feed every 5 s while the tab is visible (immediately on focus or after a local write)
 * and broadcasts changed tables to data hooks. `refreshOn` lists table prefixes whose changes also re-render the
 * server components of this shell (school name, roster-derived summaries).
 */
export function ChangeFeedProvider({workspaceId,link,refreshOn=[configChange],children}:{
  workspaceId?:string; link?:string; refreshOn?:readonly string[]; children?:ReactNode;
}) {
  const router = useRouter();
  const refreshRef = useRef(refreshOn);
  useEffect(()=>{refreshRef.current = refreshOn;});

  useEffect(()=>{
    if (!workspaceId && !link) return;
    const scope: Record<string,string> = workspaceId ? {workspace:workspaceId} : {link:link!};
    let cursor: number | undefined, timer = 0, running = false, again = false, failures = 0, stopped = false, controller: AbortController | undefined;
    const seen = new Set<number>();
    const schedule = (delay:number) => {
      window.clearTimeout(timer);
      if (!stopped && document.visibilityState === 'visible') timer = window.setTimeout(poll, delay);
    };
    async function poll() {
      if (stopped) return;
      if (running) { again = true; return; }
      running = true; again = false;
      controller = new AbortController();
      try {
        const query = new URLSearchParams(scope);
        if (cursor !== undefined) query.set('since', String(cursor));
        const response = await fetch('/api/workspace/changes?' + query, {cache:'no-store', signal:controller.signal});
        if (response.status === 401 || response.status === 403) { failures = 0; stopped = true; return; }
        if (!response.ok) throw new Error(String(response.status));
        const result = await response.json() as {cursor:number; events?:{id:number; source:string}[]};
        const fresh = cursor === undefined ? [] : (result.events ?? []).filter(event=>!seen.has(event.id));
        for (const event of result.events ?? []) seen.add(event.id);
        if (seen.size > 2000) { const keep = [...seen].slice(-500); seen.clear(); keep.forEach(id=>seen.add(id)); }
        cursor = Math.max(cursor ?? 0, Number(result.cursor) || 0);
        failures = 0;
        const sources = [...new Set(fresh.map(event=>event.source))];
        if (sources.length) {
          emitWorkspaceChange(sources);
          if (changeMatches(refreshRef.current, sources)) router.refresh();
        }
      } catch {
        if (controller.signal.aborted) return;
        failures++;
      } finally {
        running = false;
        if (!stopped) {
          if (again) schedule(0);
          else schedule(failures ? Math.min(maxBackoff, interval * 2 ** failures) : interval);
        }
      }
    }
    const wake = () => {
      if (document.visibilityState !== 'visible') { window.clearTimeout(timer); return; }
      stopped = false;
      schedule(0);
    };
    const offPoke = onChangeFeedPoke(()=>{ if (!stopped) schedule(250); });
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    schedule(0);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      controller?.abort();
      offPoke();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  },[workspaceId,link,router]);

  return <>{children}</>;
}

/** Calls `onChange` (debounced) when any of `dependencies` changes in this school. */
export function useWorkspaceChanges(dependencies:readonly string[] | undefined, onChange:()=>void) {
  const callback = useRef(onChange);
  useEffect(()=>{callback.current = onChange;});
  const key = dependencies?.join('|') ?? '';
  useEffect(()=>{
    if (!key) return;
    const list = key.split('|');
    let timer = 0;
    const off = onWorkspaceChange(sources=>{
      if (!changeMatches(list, sources)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(()=>callback.current(), 50);
    });
    return () => { off(); window.clearTimeout(timer); };
  },[key]);
}

export {anyChange};
