import {familyNoticeArchiveLastPage} from '@/features/family-portal/lib/family-portals';

export function NoticeArchivePagination({page,hasMore,loading,onPageChange}:{
  page:number;hasMore?:boolean;loading:boolean;onPageChange:(page:number)=>void;
}) {
  if (page===0 && !hasMore) return null;
  return <nav aria-label="Notice archive pages" className="family-notice-pagination">
    <button className="button" type="button" disabled={loading||page===0}
      onClick={()=>onPageChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button className="button" type="button" disabled={loading||!hasMore||page>=familyNoticeArchiveLastPage}
      onClick={()=>onPageChange(page+1)}>Next</button>
  </nav>;
}
