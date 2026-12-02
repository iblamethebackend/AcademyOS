import type {Metadata} from 'next';
import {SystemPage} from '@/components/site/system-page';

export const metadata: Metadata = {title: 'Page not found · AcademyOS'};

export default function NotFound() {
  return <SystemPage code="404" title="We couldn’t find that page." body="The link may be out of date, or the page may have moved. Check the address, or pick up from one of these pages."/>;
}
