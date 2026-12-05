'use client';

import type {ReactNode} from 'react';
import {useTheme} from '@/shared/ui/theme-toggle';
import {EntryWindow} from '@/shared/ui/mac-entry';
import '@/shared/styles/entry-theme.css';

/** Hosts the demo request form in a macOS window that follows the site appearance. */
export function DemoWindow({children}: {children: ReactNode}) {
  const {theme} = useTheme();
  return <div className="app-entry demo-request-window-scope" data-theme={theme}>
    <EntryWindow title="Book a demo" size="md" className="demo-request-window">{children}</EntryWindow>
  </div>;
}
