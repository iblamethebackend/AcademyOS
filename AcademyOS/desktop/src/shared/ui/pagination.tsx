/** Highest zero-based page index the paged list endpoints accept (`page` is at most 5 digits). */
export const lastPageIndex = 10000;

/**
 * Previous / "Page n" / Next pager for offset-paged lists.
 * Renders nothing on the first page when there is no next page.
 * Pass `label` to render a labelled `<nav>` landmark instead of a plain `<div>`.
 */
export function Pagination({page,hasMore,onChange,loading,label,className='arts-assets-pagination'}:{
  page:number;hasMore:boolean|undefined;onChange:(next:number)=>void;loading:boolean;
  label?:string;className?:string;
}) {
  if (!page && !hasMore) return null;
  const controls = <>
    <button type="button" className="button" disabled={!page||loading} onClick={()=>onChange(page-1)}>Previous</button>
    <span>Page {page+1}</span>
    <button type="button" className="button" disabled={!hasMore||loading||page>=lastPageIndex} onClick={()=>onChange(page+1)}>Next</button>
  </>;
  return label
    ? <nav aria-label={label} className={className}>{controls}</nav>
    : <div className={className}>{controls}</div>;
}
