'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Brand } from './brand';
import { DashIcon as Icon } from './dashboard-icons';
import { useTheme } from './theme-toggle';
import { BouncingSquareLoader } from './ui/bouncing-square-loader';
import { TrafficLights } from './ui/mac-chrome';
import './workspace-loading.css';

export function WorkspaceLoadingStatus({
  label = 'Preparing your school workspace…',
  detail,
  actions,
}: {
  label?: string;
  detail?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="workspace-loading-pending">
      <div className="workspace-loading-status" role="status">
        <BouncingSquareLoader/>
        <p className="workspace-loading-title">{label}</p>
        {detail && <p className="workspace-loading-detail">{detail}</p>}
      </div>
      {actions}
    </div>
  );
}

export function WorkspaceLoadingShell({children}:{children:ReactNode}) {
  const { theme } = useTheme();
  return (
    <div className="app-shell workspace-ui workspace-loading-shell" data-theme={theme}>
      {/* Same window, sidebar and toolbar geometry as ApplicationShell so the hand-off does not jump. */}
      <div className="mac-window" data-has-nav="true">
        <aside className="app-sidebar workspace-loading-sidebar" aria-hidden="true">
          <div className="mac-sidebar-titlebar"><TrafficLights/></div>
          <div className="workspace-loading-source">
            {[64, 48, 72, 56, 40, 68, 52, 60, 44].map((width, index) => <i key={index} style={{width: width + '%'}}/>)}
          </div>
        </aside>
        <div className="app-workspace">
          <header className="app-topbar mac-toolbar">
            <div className="app-top-start"><div className="mac-toolbar-title"><Brand compact href="/workspace"/></div></div>
          </header>
          <main className="app-content-scroll workspace-loading-screen">{children}</main>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceLoading({ error, onRetry, noWorkspace = false }: {
  error?: string;
  onRetry?: () => void;
  noWorkspace?: boolean;
}) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (error) return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [error]);

  const actions = (error || slow) && (
    <div className="workspace-loading-actions">
      {onRetry && <button className="button" type="button" onClick={onRetry}>Try again <Icon name="arrow" size={14}/></button>}
      {noWorkspace ? <Link href="/register-school">Set up your school</Link> : <Link href="/login">Back to sign in</Link>}
    </div>
  );

  return (
    <WorkspaceLoadingShell>
      {error ? (
        <div className="workspace-loading-card">
          <div className="workspace-loading-status" role="alert">
            <span className="workspace-loading-indicator" aria-hidden="true"><Icon name="warning" size={21}/></span>
            <h1 className="workspace-loading-title">Unable to open your workspace</h1>
            <p className="workspace-loading-detail">{error}</p>
          </div>
          {actions}
        </div>
      ) : (
        <WorkspaceLoadingStatus
          label="Opening your workspace…"
          detail={slow ? 'Still connecting. Thanks for your patience.' : undefined}
          actions={actions}
        />
      )}
    </WorkspaceLoadingShell>
  );
}
