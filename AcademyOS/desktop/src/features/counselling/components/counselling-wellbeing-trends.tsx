'use client';

import {wellbeingTrendsEndpoint as endpoint,type WellbeingTrends} from '@/features/counselling/lib/wellbeing';
import {CounsellingError,counsellingDateLabel,counsellingUrl} from './counselling-controls';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/features/counselling/styles/wellbeing-check-in.css';

export function CounsellingWellbeingTrends({workspaceId}:{workspaceId:string}) {
  const resource = useAcademicResource<WellbeingTrends>(counsellingUrl(endpoint,workspaceId,{}));
  const weeks = resource.data?.weeks;
  const hasResults = weeks?.some(week=>week.mood!==null);
  return <section className="counselling-workspace" aria-labelledby="wellbeing-trends-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading">
      <div><h3 id="wellbeing-trends-title">Wellbeing trends</h3>
        <p>Your caseload over the last eight completed weeks.</p></div>
      {weeks&&<button type="button" className="button" onClick={resource.reload}>Refresh trends</button>}
    </header>
    <p className="counselling-message">Averages are rounded to the nearest half point. A week needs at least five students responding before results are shown.</p>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<p className="counselling-message" role="status">Loading wellbeing trends…</p>}
    {weeks&&!hasResults&&<p className="counselling-message">No weeks have enough responses to show a trend yet.</p>}
    {weeks&&hasResults&&<table className="wellbeing-trend-table" aria-label="Average wellbeing scores by week">
      <thead><tr><th scope="col">Week of</th><th scope="col">Mood</th><th scope="col">Schoolwork manageability</th></tr></thead>
      <tbody>{weeks.map(week=><tr key={week.weekOf}>
        <th scope="row"><time dateTime={week.weekOf}>{counsellingDateLabel(week.weekOf)}</time></th>
        {week.mood===null||week.schoolwork===null
          ? <td colSpan={2} className="wellbeing-suppressed">Results hidden</td>
          : <><td><Score value={week.mood}/></td><td><Score value={week.schoolwork}/></td></>}
      </tr>)}</tbody>
    </table>}
  </section>;
}

function Score({value}:{value:number}) {
  return <span className="wellbeing-score"><strong>{value.toFixed(1)}</strong> / 5</span>;
}
