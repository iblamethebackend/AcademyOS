import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { DemoRequestForm } from '@/features/site/components/landing/demo-request-form';
import { MarketingShell } from '@/features/site/components/landing/marketing-shell';
import { DemoWindow } from './demo-window';
import './book-a-demo.css';

export const metadata: Metadata = {
  title: 'Book a school demo · AcademyOS',
  description: 'Request a walkthrough of AcademyOS for your school team.',
};

export default function BookADemoPage() {
  return (
    <MarketingShell>
      <main id="landing-main" className="demo-request-main">
        <div className="demo-request-layout">
          <header className="demo-request-intro">
            <p className="demo-request-kicker">Book a demo</p>
            <h1>See AcademyOS run <span>your school day.</span></h1>
            <p>Tell us what your school needs. We’ll reply by email to set up a walkthrough for your team, focused on how your school runs.</p>
            <Link className="demo-request-secondary" href="/platform/try-now">
              Explore the platform first <ArrowRight size={16} strokeWidth={1.9} aria-hidden="true"/>
            </Link>
          </header>
          <DemoWindow><DemoRequestForm/></DemoWindow>
          <section className="demo-request-next" aria-labelledby="demo-request-next-title">
            <h2 id="demo-request-next-title">What happens next</h2>
            <ol role="list">
              <li><span aria-hidden="true">1</span>You tell us what your school needs</li>
              <li><span aria-hidden="true">2</span>We reply by email to find a time</li>
              <li><span aria-hidden="true">3</span>A walkthrough for your team</li>
            </ol>
          </section>
        </div>
      </main>
    </MarketingShell>
  );
}
