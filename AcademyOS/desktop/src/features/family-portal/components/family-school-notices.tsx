'use client';

import {useState,type FormEvent} from 'react';
import {familyNoticeSearchLimit,type FamilyNoticeArchivePage,type FamilyNoticeReceipt,type FamilyPortalNotice} from '@/features/family-portal/lib/family-portals';
import {NoticeItem} from '@/features/communications/components/family-notice-item';
import {Pagination} from '@/shared/ui/pagination';
import {useAcademicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function FamilySchoolNotices({link,recent}:{link:string;recent:FamilyPortalNotice[]}) {
  const request=useAcademicRequest();
  const [archive,setArchive] = useState(false);
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState('');
  const [page,setPage] = useState(0);
  const [receipts,setReceipts] = useState<Record<string,FamilyNoticeReceipt>>({});
  const resource=useAcademicResource<FamilyNoticeArchivePage<FamilyPortalNotice>>(archive
    ? '/api/family?'+new URLSearchParams({link,archive:'1',q:query,page:String(page)})
    : undefined);

  const notices=archive ? resource.data?.notices : recent;

  function searchArchive(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(search.trim());
    setPage(0);
  }

  function clearSearch() {
    setSearch('');
    setQuery('');
    setPage(0);
  }

  return <section className="family-panel family-school-notices" id="family-notices" aria-labelledby="family-notices-title">
    <div className="family-notices-heading">
      <h2 id="family-notices-title">{archive?'Notice archive':'School notices'}</h2>
      <button className="button" type="button" onClick={()=>{
        if (!archive) resource.reload();
        setArchive(!archive);
      }}>
        {archive?'Recent notices':'Search older notices'}
      </button>
    </div>
    {archive&&<form className="family-notice-search" role="search" aria-label="Search school notices" onSubmit={searchArchive}>
      <label>Find a notice
        <input name="noticeSearch" type="search" value={search} maxLength={familyNoticeSearchLimit}
          placeholder="Title or message" onChange={event=>setSearch(event.target.value)}/>
      </label>
      <button className="button" type="submit">Search</button>
      {query&&<button className="button" type="button" onClick={clearSearch}>Clear search</button>}
    </form>}
    {resource.loading&&<AppLoading label="Loading notices…"/>}
    {resource.error&&<p role="alert" className="error">{resource.error}{' '}
      <button className="text-button" type="button" onClick={resource.reload}>Retry</button>
    </p>}
    {notices&&(notices.length ? <ul className="family-list">{notices.map(notice=>{
      const receipt=receipts[notice.id];
      return <NoticeItem key={notice.id} notice={{
        ...notice,readAt:notice.readAt??receipt?.readAt??null,
        acknowledgedAt:notice.acknowledgedAt??receipt?.acknowledgedAt??null,
      }} showYear={archive} recordReceipt={action=>request<FamilyNoticeReceipt>('/api/family',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
        body:JSON.stringify({link,notice:notice.id,action}),
      })} onReceipt={value=>setReceipts(previous=>({...previous,[notice.id]:value}))}/>;
    })}</ul>:<p>{archive && (query||page>0) ? 'No notices match this search.' : 'Your school hasn’t shared any notices yet.'}</p>)}
    {archive&&<Pagination label="Notice archive pages" className="family-notice-pagination" page={page} hasMore={resource.data?.hasMore} loading={resource.loading} onChange={setPage}/>}
  </section>;
}
