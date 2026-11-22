import type { Metadata } from 'next';
import Link from 'next/link';
import { DemoRequestForm } from '@/components/landing/demo-request-form';
import { MarketingShell } from '@/components/landing/marketing-shell';
import { Icon } from '@/components/icons';
import './book-a-demo.css';

export const metadata: Metadata = {
  title: 'Book a school demo · AcademyOS',
  description: 'Request a walkthrough of AcademyOS for your school team.',
};

export default function BookADemoPage() {
  return (
    <MarketingShell>
      <main id="landing-main" className="demo-request-main lp-wrap">
        <header className="demo-request-intro">
          <h1>Book a school demo.</h1>
          <p>Tell us what your school needs. We’ll follow up by email to arrange a walkthrough for your team.</p>
          <Link href="/platform/try-now">Explore the platform <Icon name="arrow" size={16}/></Link>
        </header>
        <DemoRequestForm/>
      </main>
    </MarketingShell>
  );
}
