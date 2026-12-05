import type {NextRequest} from 'next/server';
import {academicToday} from '@/features/academics/lib/academic-timetable';
import {libraryActions,libraryTabs,type LibraryAction} from '@/features/library/lib/library';
import {isSameOrigin} from '@/server/http/request-origin';
import {validTaskDate} from '@/features/staff-shell/lib/staff-tasks';
import {academicReply,academicScope} from '@/server/tenancy/academic-scope';
import {familyStorageMissing} from '@/server/tenancy/family-access';
import {workspaceIdPattern} from '@/features/people/lib/workspace-roles';

function libraryError(error:unknown) {
  const {code,message} = (error ?? {}) as {code?:string;message?:string};
  if (code==='40001' && message) return academicReply({error:message},409);
  if (code==='22023' && message) return academicReply({error:message},400);
  if (code==='23505') return academicReply({error:'This copy code is already used in the school library.'},409);
  if (code==='23514' || code==='23502') return academicReply({error:'Check the library details and try again.'},400);
  if (familyStorageMissing(error)) return academicReply({error:'Library circulation is waiting for the school database update.'},503);
  return academicReply({error:'Library circulation could not be reached. Try again shortly.'},503);
}

export async function GET(request:NextRequest) {
  const params = request.nextUrl.searchParams;
  const workspaceId = params.get('workspaceId') ?? '';
  const view = params.get('view') ?? 'catalogue';
  const page = Number(params.get('page') ?? '0');
  const query = (params.get('q') ?? '').trim();
  const book = params.get('book');
  if (!workspaceIdPattern.test(workspaceId) || (!Object.hasOwn(libraryTabs,view) && view!=='copies' && view!=='students') ||
      !Number.isInteger(page) || page<0 || page>10000 || query.length>100 || query.includes('\0') ||
      (view==='copies' && (!book || !workspaceIdPattern.test(book))))
    return academicReply({error:'Choose a valid library view.'},400);

  try {
    const scope = await academicScope(workspaceId,'library');
    if (scope.failure) return scope.failure;
    const today = academicToday(scope.state);
    if (view==='students') {
      const search=query.toLowerCase();
      const students=scope.state.students.filter(student=>
        [student.name,student.admissionNo].join(' ').toLowerCase().includes(search))
        .slice(0,25).map(({id,name,admissionNo,grade})=>({id,name,admissionNo,grade}));
      return academicReply({students});
    }
    const {data,error} = await scope.admin.rpc('academyos_library_records',{
      p_workspace:workspaceId,p_view:view,p_page:page,p_query:query,p_book:view==='copies'?book:null,p_today:today,
    });
    return error ? libraryError(error) : academicReply({...data,today});
  } catch (error) {
    return libraryError(error);
  }
}

function text(value:unknown,max:number,min=0) {
  if (typeof value!=='string') return null;
  const clean=value.trim();
  return clean.length>=min && clean.length<=max && !clean.includes('\0') ? clean : null;
}

export async function POST(request:NextRequest) {
  if (!isSameOrigin(request)) return academicReply({error:'Invalid request origin.'},403);
  const body = await request.json().catch(()=>null);
  const {workspaceId,action,id} = body ?? {};
  if (typeof workspaceId!=='string' || !workspaceIdPattern.test(workspaceId) || typeof id!=='string' ||
      !workspaceIdPattern.test(id) || !libraryActions.includes(action as LibraryAction))
    return academicReply({error:'Choose a valid library action.'},400);
  try {
    const scope = await academicScope(workspaceId,'library');
    if (scope.failure) return scope.failure;
    const today=academicToday(scope.state);
    let values:Record<string,unknown>={};
    if (action==='add_book' || action==='edit_book') {
      const title=text(body.title,160,1);
      const author=text(body.author ?? '',120);
      const isbn=text(body.isbn ?? '',35)?.replace(/[\s-]/g,'').toUpperCase();
      if (!title || author===null || isbn===undefined || (isbn!==''&&!/^(?:[0-9]{9}[0-9X]|[0-9]{13})$/.test(isbn)))
        return academicReply({error:'Enter a title and a valid 10- or 13-character ISBN if available.'},400);
      const {revision}=body;
      if (action==='edit_book' && (!Number.isInteger(revision) || revision<1 || revision>2147483646))
        return academicReply({error:'Reload the catalogue before editing this title.'},400);
      values={title,author,isbn,revision};
    } else if (action==='add_copy') {
      const code=text(body.code,48,1);
      const {bookId}=body;
      if (!code || typeof bookId!=='string' || !workspaceIdPattern.test(bookId))
        return academicReply({error:'Enter a unique copy code for an existing title.'},400);
      values={bookId,code};
    } else if (action==='checkout') {
      const {copyId,studentId,dueOn}=body;
      if (typeof copyId!=='string' || !workspaceIdPattern.test(copyId) || typeof studentId!=='string' ||
          !studentId || studentId.length>64 || studentId.includes('\0') || !validTaskDate(dueOn) || dueOn<today)
        return academicReply({error:'Choose a copy, student and due date on or after today.'},400);
      values={copyId,studentId,dueOn};
    }
    const {error} = await scope.admin.rpc('academyos_update_library',{
      p_workspace:workspaceId,p_setup_revision:scope.revision,p_actor:scope.userId,p_action:action,p_id:id,p_today:today,p_values:values,
    });
    return error ? libraryError(error) : academicReply({saved:true});
  } catch (error) {
    return libraryError(error);
  }
}
