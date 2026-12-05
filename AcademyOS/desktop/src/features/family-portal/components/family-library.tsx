'use client';

import {useState,type FormEvent} from 'react';
import type {FamilyLibraryBook,FamilyLibraryLoan,LibraryPage} from '@/features/library/lib/library';
import {dateLabel} from '@/features/teacher/lib/model';
import {Badge} from '@/shared/ui/primitives';
import {useAcademicResource} from '@/shared/hooks/use-academic-resource';
import {AppLoading} from '@/shared/ui/workspace-data';

export function FamilyLibrary({link,guardian}:{link:string;guardian:boolean}) {
  const [view,setView] = useState<'loans'|'catalogue'>('loans');
  return <section className="family-panel" id="family-library" aria-labelledby="family-library-title">
    <h2 id="family-library-title">Library</h2>
    {!guardian && <div className="family-library-actions" role="group" aria-label="Library view">
      <button className="button" type="button" aria-pressed={view==='loans'} onClick={()=>setView('loans')}>Books on loan</button>
      <button className="button" type="button" aria-pressed={view==='catalogue'} onClick={()=>setView('catalogue')}>Catalogue</button>
    </div>}
    <LibraryRecords key={view} link={link} view={view}/>
  </section>;
}

function LibraryRecords({link,view}:{link:string;view:'loans'|'catalogue'}) {
  const [page,setPage] = useState(0);
  const [search,setSearch] = useState('');
  const [query,setQuery] = useState('');
  const catalogue = view==='catalogue';
  const params = new URLSearchParams({link,view,page:String(page)});
  if (catalogue && query) params.set('q',query);
  const resource = useAcademicResource<LibraryPage<FamilyLibraryLoan|FamilyLibraryBook>>('/api/family/library?'+params);
  const data = resource.data;

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(0);
    const value = search.trim();
    if (!page && query===value) resource.reload();
    setQuery(value);
  }

  return <div className="family-library-body">
    {catalogue && <form className="family-library-search" role="search" aria-label="School library catalogue" onSubmit={submit}>
      <label>Search by title or author
        <input type="search" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/>
      </label>
      <button className="button" type="submit">Search</button>
    </form>}
    {resource.loading && <AppLoading label={catalogue?'Loading catalogue…':'Loading books on loan…'}/>}
    {resource.error && <p className="error" role="alert">{resource.error} <button className="text-button" type="button" onClick={resource.reload}>Retry</button></p>}
    {data && (data.records.length ? <ul className="family-list">
      {data.records.map(book=><li className="family-library-row" key={book.id}>
        <div><h3>{book.title}</h3>{book.author && <small>{book.author}</small>}</div>
        {'dueOn' in book ? <div className="family-library-due">
          <span>Due <time dateTime={book.dueOn}>{dateLabel(book.dueOn,{day:'numeric',month:'short',year:'numeric'})}</time></span>
          {book.dueOn<=data.today && <Badge tone={book.dueOn<data.today?'rose':'sand'}>
            {book.dueOn<data.today?'Overdue':'Due today'}
          </Badge>}
        </div> : <Badge tone={book.available?'sage':'neutral'}>{book.available?'Available':'Unavailable'}</Badge>}
      </li>)}
    </ul> : <p>{catalogue ? (query?'No titles match your search.':'The school library has no catalogue titles yet.') : 'No books are currently on loan.'}</p>)}
    {(page>0 || data?.hasMore) && <div className="family-library-actions">
      <button className="button" type="button" disabled={page===0 || resource.loading} onClick={()=>setPage(page-1)}>Previous</button>
      <span>Page {page+1}</span>
      <button className="button" type="button" disabled={!data?.hasMore || page===10000} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
  </div>;
}
