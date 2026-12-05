'use client';

import {useRouter} from 'next/navigation';
import {useEffect, useState, useSyncExternalStore} from 'react';
import {flushSync} from 'react-dom';
import {ChevronLeft, ChevronRight, Moon, Sun} from 'lucide-react';
import './mac-chrome.css';

type NavigationApi = {canGoBack?: boolean; canGoForward?: boolean; addEventListener: (type: string, listener: () => void) => void; removeEventListener: (type: string, listener: () => void) => void};
function navigationApi() { return typeof window === 'undefined' ? undefined : (window as Window & {navigation?: NavigationApi}).navigation; }

function subscribeFullscreen(callback: () => void) {
  document.addEventListener('fullscreenchange', callback);
  return () => document.removeEventListener('fullscreenchange', callback);
}

/** macOS window controls. Each light performs a real action supplied by the window. */
export function TrafficLights({onClose, onMinimize, closeLabel = 'Close workspace', minimizeLabel = 'Hide sidebar', className = ''}: {
  onClose?: () => void;
  onMinimize?: () => void;
  closeLabel?: string;
  minimizeLabel?: string;
  className?: string;
}) {
  const fullscreen = useSyncExternalStore(subscribeFullscreen, () => !!document.fullscreenElement, () => false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  useEffect(() => { setCanFullscreen(!!document.fullscreenEnabled); }, []);
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }
  return <div className={`mac-traffic ${className}`} role="group" aria-label="Window controls">
    <button type="button" className="mac-light mac-light--close" aria-label={closeLabel} title={closeLabel} onClick={onClose} disabled={!onClose}>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5"/></svg>
    </button>
    <button type="button" className="mac-light mac-light--minimize" aria-label={minimizeLabel} title={minimizeLabel} onClick={onMinimize} disabled={!onMinimize}>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6h6"/></svg>
    </button>
    <button type="button" className="mac-light mac-light--zoom" aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'} title={fullscreen ? 'Exit full screen' : 'Enter full screen'}
      aria-pressed={fullscreen} onClick={toggleFullscreen} disabled={!canFullscreen}>
      <svg viewBox="0 0 12 12" aria-hidden="true">{fullscreen
        ? <path d="M7 2.5v2.5h2.5M5 9.5V7H2.5" className="mac-light-fill"/>
        : <path d="M3 7.5V3h4.5zM9 4.5V9H4.5z" className="mac-light-fill"/>}</svg>
    </button>
  </div>;
}

/** Toolbar back/forward pair backed by browser history. */
export function HistoryControls() {
  const router = useRouter();
  const [state, setState] = useState({back: true, forward: true});
  useEffect(() => {
    const nav = navigationApi();
    if (!nav || nav.canGoBack === undefined) return;
    // Defer: the event fires while Next is committing a navigation inside an insertion effect.
    const update = () => queueMicrotask(() => setState({back: !!nav.canGoBack, forward: !!nav.canGoForward}));
    update();
    nav.addEventListener('currententrychange', update);
    return () => nav.removeEventListener('currententrychange', update);
  }, []);
  return <div className="mac-history" role="group" aria-label="History">
    <button type="button" className="mac-tool-button" aria-label="Back" title="Back" disabled={!state.back} onClick={() => router.back()}><ChevronLeft size={18} strokeWidth={2}/></button>
    <button type="button" className="mac-tool-button" aria-label="Forward" title="Forward" disabled={!state.forward} onClick={() => router.forward()}><ChevronRight size={18} strokeWidth={2}/></button>
  </div>;
}

/** Compact macOS-style appearance switch. */
export function AppearanceSwitch({theme, onToggle}: {theme: 'light' | 'dark'; onToggle: () => void}) {
  function toggle() {
    const root = document.documentElement;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) { onToggle(); return; }
    root.dataset.themeTransition = 'circle-blur-center';
    const transition = document.startViewTransition(() => flushSync(onToggle));
    const cleanup = () => { delete root.dataset.themeTransition; };
    void transition.finished.then(cleanup, cleanup);
  }
  return <button type="button" className="mac-appearance" role="switch" aria-checked={theme === 'dark'} aria-label="Dark appearance" title={theme === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance'} onClick={toggle}>
    <span className="mac-appearance-option" data-active={theme === 'light'}><Sun size={13} strokeWidth={2.2} aria-hidden="true"/></span>
    <span className="mac-appearance-option" data-active={theme === 'dark'}><Moon size={13} strokeWidth={2.2} aria-hidden="true"/></span>
  </button>;
}
