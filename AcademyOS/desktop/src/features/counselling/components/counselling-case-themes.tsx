'use client';

import {useId,useState,type FormEvent} from 'react';
import type {CounsellingPage} from '@/features/counselling/lib/counselling';
import {
  counsellingCaseThemesEndpoint as endpoint,counsellingThemes,isCounsellingTheme,type CounsellingCaseTheme,type CounsellingTheme,
} from '@/features/counselling/lib/counselling-leadership';
import {CounsellingError,CounsellingPages,counsellingUrl,saveCounselling} from './counselling-controls';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function CounsellingCaseThemes({workspaceId}:{workspaceId:string}) {
  const [page,setPage] = useState(0);
  const [message,setMessage] = useState('');
  const resource = useAcademicResource<CounsellingPage<CounsellingCaseTheme>>(counsellingUrl(endpoint,workspaceId,{page:String(page)}));
  return <section className="counselling-workspace" aria-labelledby="counselling-case-themes-title" data-ph-no-capture data-ph-no-record>
    <header className="counselling-heading"><div><h3 id="counselling-case-themes-title">Case themes</h3>
      <p>Choose one broad theme for each case. Leadership sees only common themes by campus.</p></div>
      {resource.data&&<button className="button" type="button" onClick={resource.reload}>Refresh</button>}
    </header>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading case themes…"/>}
    {message&&<p className="counselling-message" role="status">{message}</p>}
    {resource.data?.records.length===0&&<p className="counselling-message">No cases on this page.</p>}
    {!!resource.data?.records.length&&<ul className="counselling-rows" aria-label="Cases in your caseload">
      {resource.data.records.map(item=><li className="counselling-row" key={item.id+':'+item.theme}>
        <div><h3>{item.studentName}</h3>{item.reference&&<p>{item.reference}</p>}</div>
        <CaseThemeForm workspaceId={workspaceId} item={item} onSaved={()=>{
          setMessage('Case theme saved.');resource.reload();
        }}/>
      </li>)}
    </ul>}
    <CounsellingPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading} onChange={setPage}/>
  </section>;
}

function CaseThemeForm({workspaceId,item,onSaved}:{workspaceId:string;item:CounsellingCaseTheme;onSaved:()=>void}) {
  const inputId = useId();
  const [theme,setTheme] = useState<CounsellingTheme|null>(item.theme);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving||theme===item.theme) return;
    setSaving(true);setError('');
    try {
      await saveCounselling(endpoint,{workspaceId,studentId:item.id,theme,expected:item.theme});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The case theme could not be saved.');
    } finally {
      setSaving(false);
    }
  }
  return <form className="counselling-form" onSubmit={save}>
    <div className="counselling-actions">
      <div className="counselling-field">
        <label htmlFor={inputId}>Reporting theme</label>
        <select id={inputId} value={theme??''} disabled={saving} onChange={event=>{
          setTheme(isCounsellingTheme(event.target.value)?event.target.value:null);setError('');
        }}>
          <option value="">Unclassified</option>
          {Object.entries(counsellingThemes).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <button className="button" type="submit" disabled={saving||theme===item.theme}>{saving?'Saving…':'Save theme'}</button>
    </div>
    <CounsellingError error={error}/>
  </form>;
}
