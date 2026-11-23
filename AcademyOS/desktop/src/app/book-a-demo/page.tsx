import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { DemoRequestForm } from '@/components/landing/demo-request-form';
import { MarketingShell } from '@/components/landing/marketing-shell';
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
            <h1>Book a school <span>demo.</span></h1>
            <p>Tell us what your school needs. We’ll follow up by email to arrange a walkthrough for your team.</p>
            <Link className="demo-request-secondary" href="/platform/try-now">
              Explore the platform <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true"/>
            </Link>
          </header>
          <DemoRequestForm/>
          <section className="demo-request-next" aria-labelledby="demo-request-next-title">
            <h2 id="demo-request-next-title">What happens next</h2>
            <ol role="list">
              <li><span aria-hidden="true">1</span>Tell us what your school needs</li>
              <li><span aria-hidden="true">2</span>We follow up by email</li>
              <li><span aria-hidden="true">3</span>Walkthrough for your team</li>
            </ol>
          </section>
        </div>
      </main>
    </MarketingShell>
  );
}
