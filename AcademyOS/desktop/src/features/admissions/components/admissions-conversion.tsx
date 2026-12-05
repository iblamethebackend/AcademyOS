'use client';

import {useState,type FormEvent} from 'react';
import {
  admissionsConversionPath,conversionStages,type AdmissionsConversionReport,type CampusConversionRow,
  type ConversionCounts,type ConversionRow,
} from '@/features/admissions/lib/admissions-conversion';
import type {ApprovalView} from '@/features/communications/lib/approvals';
import {dateLabel} from '@/features/teacher/lib/model';
import {Field} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import './admissions-conversion.css';
import {AppLoading} from '@/shared/ui/workspace-data';

type Filters = {from:string;through:string;grade:string;campus:string};
type FilterOptions = Pick<AdmissionsConversionReport,'grades'|'campuses'|'today'>;
const countFormat = new Intl.NumberFormat('en-IN');
const rateFormat = new Intl.NumberFormat('en-IN',{style:'percent',maximumFractionDigits:1});
const rate = (count:number,enquiries:number) => enquiries ? rateFormat.format(count/enquiries) : '—';
const enquiryCount = (count:number) => countFormat.format(count)+(count===1 ? ' enquiry' : ' enquiries');
const periodDate = (date:string) => dateLabel(date,{day:'numeric',month:'short',year:'numeric'});

export function AdmissionsConversion({workspaceId,audience}:{workspaceId:string;audience:ApprovalView}) {
  const [selection,setSelection] = useState<{filters:Filters;options:FilterOptions}>();
  const filters = selection?.filters;
  const params = new URLSearchParams({workspaceId,audience});
  if (filters) {
    params.set('from',filters.from);
    params.set('through',filters.through);
    if (filters.grade) params.set('grade',filters.grade);
    if (filters.campus==='unassigned') params.set('unassigned','true');
    else if (filters.campus) params.set('campus',filters.campus.slice('campus:'.length));
  }
  const resource = useAcademicResource<AdmissionsConversionReport>(admissionsConversionPath+'?'+params,true);
  const data = resource.data;
  const options = data ?? selection?.options;
  const canSeeUnassigned = audience==='director';
  const allCampuses = canSeeUnassigned ? 'Whole school' : 'All assigned campuses';
  const period = data && (data.from===data.through ? periodDate(data.from) : periodDate(data.from)+' – '+periodDate(data.through));

  const unassigned = data?.unassignedRows?.reduce((total,row)=>total+row.counts.enquiries,0) ?? 0;

  function apply(next:Filters) {
    if (!options) return;
    if (next.from===filters?.from && next.through===filters.through && next.grade===filters.grade && next.campus===filters.campus) {
      resource.reload();
    } else {
      setSelection({filters:next,options});
    }
  }

  return <section className="staff-card admissions-conversion" id="admissions-conversion" aria-labelledby="admissions-conversion-title">
    <h2 id="admissions-conversion-title">Admissions conversion</h2>
    <p>Follow enquiries opened in the selected dates through the stages they have reached to date.</p>
    {options && !data?.campusMissing && <ConversionFilters options={options} initial={filters ?? {
      from:data?.from ?? '',through:data?.through ?? '',grade:'',campus:'',
    }} allCampuses={allCampuses} canSeeUnassigned={canSeeUnassigned} loading={resource.loading} onApply={apply}/>}
    {resource.error && <p role="alert">{resource.error}{' '}
      <button type="button" className="text-button" onClick={resource.reload}>Retry</button>
    </p>}
    {resource.loading && <AppLoading label="Loading admissions conversion…"/>}
    {data?.campusMissing && <p>Ask your School Admin to assign you to a campus to view this report.</p>}
    {data && !data.campusMissing && <>
      <div className="conversion-summary" aria-label="Conversion for the selected enquiries">
        <div>
          <h3>Enquiry-to-enrolment rate</h3>
          {data.totals.enquiries
            ? <strong className="conversion-rate">{rate(data.totals.enrolled,data.totals.enquiries)}</strong>
            : <strong className="conversion-rate conversion-rate-empty">No enquiries yet</strong>}
          <span>{countFormat.format(data.totals.enrolled)} enrolled from {enquiryCount(data.totals.enquiries)}</span>
          <p>{period}</p>
        </div>
        <dl className="conversion-funnel">
          {conversionStages.map(({key,label})=>{
            const value = data.totals[key];
            const width = data.totals.enquiries ? value/data.totals.enquiries*100 : 0;
            return <div key={key}>
              <dt>{label}</dt>
              <dd>
                <span className="conversion-track" aria-hidden="true"><span style={{inlineSize:width+'%'}}/></span>
                <span>{countFormat.format(value)}</span>
                {key!=='enquiries' && <small>{data.totals.enquiries ? rate(value,data.totals.enquiries) : ''}</small>}
              </dd>
            </div>;
          })}
        </dl>
      </div>
      {data.totals.enquiries===0 && <p role="status">No enquiries were opened in these dates. Widen the date range or choose another grade or campus.</p>}
      {data.campusRows.length>0 && <div className="conversion-breakdown">
        <h3>Conversion by campus and grade</h3>
        <ConversionTable rows={data.campusRows} campus label="Conversion by campus and grade"/>
      </div>}
      {data.unassignedRows!==null && <div className="conversion-breakdown">
        <h3>Unassigned enquiries</h3>
        <p>{enquiryCount(unassigned)} {unassigned===1?'has':'have'} no campus recorded on an offer or enrolled section.</p>
        {data.unassignedRows.length>0 && <ConversionTable rows={data.unassignedRows} label="Unassigned enquiries by grade"/>}
      </div>}
      {data.totals.enquiries>0 && <p className="conversion-note">Rates use the enquiries in each group as the denominator. Campus comes from the enrolled section or the offer.</p>}
    </>}
  </section>;
}

function ConversionFilters({options,initial,allCampuses,canSeeUnassigned,loading,onApply}:{
  options:FilterOptions;initial:Filters;allCampuses:string;canSeeUnassigned:boolean;
  loading:boolean;onApply:(filters:Filters)=>void;
}) {
  const grades = initial.grade && !options.grades.includes(initial.grade) ? [...options.grades,initial.grade] : options.grades;
  const [error,setError] = useState('');

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const from = String(values.get('from') ?? '');
    const through = String(values.get('through') ?? '');
    if (!from || !through || from>through) {
      setError('Choose an enquiry start date on or before the end date.');
      return;
    }
    setError('');
    onApply({from,through,grade:String(values.get('grade') ?? ''),campus:String(values.get('campus') ?? '')});
  }

  return <form className="conversion-filters" aria-label="Admission conversion filters" onSubmit={submit}>
    <Field label="Enquiry start date"><input type="date" name="from" defaultValue={initial.from} max={options.today} required/></Field>
    <Field label="Enquiry end date"><input type="date" name="through" defaultValue={initial.through} max={options.today} required/></Field>
    <Field label="Grade">
      <select name="grade" defaultValue={initial.grade}>
        <option value="">All grades</option>
        {grades.map(grade=><option key={grade}>{grade}</option>)}
      </select>
    </Field>
    <Field label="Campus">
      <select name="campus" defaultValue={initial.campus}>
        <option value="">{allCampuses}</option>
        {options.campuses.map(campus=><option key={campus.id} value={'campus:'+campus.id}>{campus.name}</option>)}
        {canSeeUnassigned && <option value="unassigned">Unassigned</option>}
      </select>
    </Field>
    <button type="submit" className="button" disabled={loading}>Apply filters</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function ConversionTable({rows,campus,label}:{rows:(ConversionRow|CampusConversionRow)[];campus?:boolean;label:string}) {
  return <div className="conversion-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label} className="conversion-table">
      <thead><tr>
        {campus && <th scope="col">Campus</th>}
        <th scope="col">Grade</th>
        {conversionStages.map(stage=><th key={stage.key} scope="col">{stage.label}</th>)}
      </tr></thead>
      <tbody>{rows.map(row=><tr key={('campusId' in row ? row.campusId+'|' : '')+row.grade}>
        {'campus' in row && <td>{row.campus}</td>}
        <th scope="row">{row.grade}</th>
        {conversionStages.map(({key})=><td key={key}>
          {countFormat.format(row.counts[key])}
          {key!=='enquiries' && <small>{rate(row.counts[key],row.counts.enquiries)}</small>}
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
