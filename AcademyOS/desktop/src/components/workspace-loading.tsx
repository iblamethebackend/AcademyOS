'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Brand } from './brand';
import { DashIcon as Icon } from './dashboard-icons';
import { useTheme } from './theme-toggle';
import { BouncingSquareLoader } from './ui/bouncing-square-loader';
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
      <header className="app-topbar">
        <div className="app-top-start"><Brand compact href="/workspace"/></div>
      </header>
      <div className="app-shell-body" data-has-nav="true">
        <div className="workspace-loading-rail" aria-hidden="true"/>
        <div className="workspace-loading-rail" aria-hidden="true"/>
        <main className="app-workspace workspace-loading-screen">{children}</main>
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
