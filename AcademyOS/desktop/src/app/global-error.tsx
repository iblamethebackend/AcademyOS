'use client';

import {useEffect} from 'react';
import {SystemPage} from '@/components/site/system-page';

// Renders its own document: global styles from the root layout are not included, so SystemPage imports site.css itself.
export default function GlobalError({error, retry}: {error: unknown; retry: () => void}) {
  useEffect(() => { console.error(error); }, [error]);
  return <html lang="en"><body style={{margin: 0}}>
    <title>Something went wrong · AcademyOS</title>
    <SystemPage standalone code="Something went wrong" title="AcademyOS didn’t load." body="It may be a temporary problem. Try again in a moment." onRetry={() => retry()}/>
  </body></html>;
}
