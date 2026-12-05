'use client';

import {
  counsellingLeadershipEndpoint as endpoint,counsellingThemes,type CounsellingLeadershipTrends as Trends,
} from '@/features/counselling/lib/counselling-leadership';
import {CounsellingError,counsellingUrl} from './counselling-controls';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './counselling-leadership-trends.css';

const monthLabel = new Intl.DateTimeFormat('en-IN',{month:'short',year:'numeric',timeZone:'UTC'});

export function CounsellingLeadershipTrends({workspaceId,audience}:{workspaceId:string;audience:'director'|'principal'}) {
  const resource = useAcademicResource<Trends>(counsellingUrl(endpoint,workspaceId,{audience}));
  const campuses = resource.data?.campuses;
  const maxCount = Math.max(1,...(campuses??[]).flatMap(campus=>campus.months.map(month=>month.count??0)));
  return <section id="counselling-leadership-trends" className="arts-assets counselling-workspace"
    aria-labelledby="counselling-leadership-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading">
      <div><h2 id="counselling-leadership-title">{audience==='director'?'By campus':'Counselling trends'}</h2>
        <p>New case counts for the last four completed months, plus common themes across current cases.</p></div>
      {campuses&&<button className="button" type="button" onClick={resource.reload}>Refresh trends</button>}
    </header>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<p className="counselling-message" role="status">Loading counselling trends…</p>}
    {campuses?.length===0&&<p className="counselling-message">Your school hasn’t assigned you a campus.</p>}
    {!!campuses?.length&&<>
      <p className="counselling-message">Counts and themes need at least five cases. A total is also hidden if it would reveal a smaller group.</p>
      <div className="counselling-trend-campuses">
        {campuses.map(campus=><article key={campus.campusId} className="counselling-trend-campus" aria-label={campus.campusName}>
          <header><h3>{campus.campusName}</h3>
            <p>{campus.caseCount===null?'Current case count hidden':<><strong>{campus.caseCount}</strong> current cases</>}</p></header>
          <h4>New cases</h4>
          <ul className="counselling-trend-months" aria-label="New cases by month">
            {campus.months.map(month=><li key={month.from}>
              <time dateTime={month.from.slice(0,7)}>{monthLabel.format(new Date(month.from+'T00:00:00Z'))}</time>
              {month.count===null?<span className="counselling-trend-hidden">Hidden</span>:<>
                <span className="counselling-trend-track" aria-hidden="true">
                  <span style={{inlineSize:(month.count/maxCount*100)+'%'}}/>
                </span>
                <strong>{month.count}</strong>
              </>}
            </li>)}
          </ul>
          <h4>Common themes</h4>
          {campus.themes.length
            ? <ul className="counselling-trend-themes">{campus.themes.map(theme=><li key={theme}>{counsellingThemes[theme]}</li>)}</ul>
            : <p className="counselling-trend-hidden">No themes meet the reporting threshold.</p>}
        </article>)}
      </div>
    </>}
  </section>;
}
