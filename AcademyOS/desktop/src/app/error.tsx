'use client';

import {useEffect} from 'react';
import {SystemPage} from '@/components/site/system-page';

export default function Error({error, retry}: {error: unknown; retry: () => void}) {
  useEffect(() => { console.error(error); }, [error]);
  return <SystemPage code="Something went wrong" title="This page didn’t load." body="It may be a temporary problem. Try again, and if it keeps happening, contact the team or your school administrator."
    onRetry={() => retry()}/>;
}
