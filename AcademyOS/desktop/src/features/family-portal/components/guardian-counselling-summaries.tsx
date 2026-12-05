'use client';

import {useRef,useState} from 'react';
import type {CounsellingPage} from '@/features/counselling/lib/counselling';
import {guardianParentSummariesEndpoint as endpoint,type ParentSummary,type ParentSummaryDetail} from '@/features/counselling/lib/counselling-parent-summaries';
import {CounsellingError,CounsellingPages} from '@/features/counselling/components/counselling-controls';
import {Modal} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function GuardianCounsellingSummaries({link}:{link:string}) {
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState<string>();
  const opener = useRef<HTMLButtonElement>(null);
  const resource = useAcademicResource<CounsellingPage<ParentSummary>>(endpoint+'?'+new URLSearchParams({link,page:String(page)}));
  return <section id="family-counselling-summaries" className="family-panel counselling-workspace"
    aria-labelledby="family-counselling-summaries-title" data-ph-no-capture data-ph-no-record>
    <h2 id="family-counselling-summaries-title" className="counselling-header">Counselling summaries</h2>
    <CounsellingError error={resource.error} retry={resource.reload}/>
    {resource.loading&&<AppLoading label="Loading shared summaries…"/>}
    {resource.data?.records.length===0&&<p className="counselling-message">No summaries have been shared with you for this child.</p>}
    {!!resource.data?.records.length&&<ul className="counselling-rows" aria-label="Summaries shared with you">
      {resource.data.records.map(item=><li className="counselling-row" key={item.id}>
        <div><h3>{item.title}</h3>
          <p><time dateTime={item.publishedAt}>{new Date(item.publishedAt).toLocaleDateString('en-IN',{dateStyle:'medium'})}</time></p></div>
        <button className="button" type="button" aria-label={'Read '+item.title} onClick={event=>{
          opener.current=event.currentTarget;setSelected(item.id);
        }}>Read summary</button>
      </li>)}
    </ul>}
    <CounsellingPages page={page} hasMore={resource.data?.hasMore} disabled={resource.loading} onChange={setPage}/>
    {selected&&<Modal title="Counselling summary" eyebrow="" className="counselling-dialog" returnFocus={opener} onClose={()=>setSelected(undefined)}>
      <GuardianSummaryDetail link={link} id={selected}/>
    </Modal>}
  </section>;
}

function GuardianSummaryDetail({link,id}:{link:string;id:string}) {
  const detail = useAcademicResource<ParentSummaryDetail>(endpoint+'?'+new URLSearchParams({link,id}));
  return <div className="counselling-workspace" data-ph-no-capture data-ph-no-record>
    <CounsellingError error={detail.error} retry={detail.reload}/>
    {detail.loading&&<AppLoading label="Opening your summary…"/>}
    {detail.data&&<div><h3 className="counselling-header">{detail.data.title}</h3>
      <p className="counselling-note">{detail.data.body}</p></div>}
  </div>;
}
