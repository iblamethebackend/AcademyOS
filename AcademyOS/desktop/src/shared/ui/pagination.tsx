export function TransportPagination({page,hasMore,onChange,loading}:{
  page:number;hasMore:boolean|undefined;onChange:(next:number)=>void;loading:boolean;
}) {
  if (!page && !hasMore) return null;
  return <div className="arts-assets-pagination">
    <button type="button" className="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!hasMore||loading||page>=10000} onClick={()=>onChange(page+1)}>Next</button>
  </div>;
}
