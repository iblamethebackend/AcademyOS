import './academic-year.css';

export function AcademicYearSkeleton() {
  return <div role="status">
    <span className="summary-sr-only">Loading academic year settings…</span>
    <div className="academic-layout academic-skeleton" aria-hidden="true">
      <aside className="academic-rail"><div className="academic-card"><i/><i/><i/><i/></div></aside>
      <div className="academic-form">
        {[0, 1, 2].map(index => <div className="academic-card" key={index}><i/><i/><i/></div>)}
      </div>
    </div>
  </div>;
}
