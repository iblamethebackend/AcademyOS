'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {hostelMeals,type HostelCampus,type HostelMeal} from '@/features/hostel/lib/hostel';
import type {HostelMessPlan} from '@/features/hostel/lib/hostel-mess-planning';
import {dateLabel} from '@/features/teacher/lib/model';
import {Field,Modal} from '@/shared/ui/primitives';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';

const endpoint='/api/staff/hostel/mess-planning';
type Editor={campus:HostelCampus;meal:HostelMeal;date:string;menu:string;revision:number};
const meals=Object.entries(hostelMeals) as [HostelMeal,string][];

export function HostelMessPlanning({workspaceId,campus}:{workspaceId:string;campus:string}) {
  const [selectedDate,setSelectedDate]=useState('');
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const params=new URLSearchParams({workspaceId});
  if (campus) params.set('campus',campus);
  if (selectedDate) params.set('date',selectedDate);
  const {data,error,loading,reload}=useAcademicResource<HostelMessPlan>(endpoint+'?'+params,true);
  const menus=new Map(data?.menus.map(menu=>[menu.campusId+':'+menu.meal,menu]));
  const date=selectedDate||data?.date||'';
  const canEdit=Boolean(data && data.date>=data.today);

  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) reload()};
    const timer=window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[reload]);

  function selectDate(next:string) {
    setSelectedDate(next===data?.today?'':next);
    setNotice('');
  }

  return <section id="hostel-mess-planning" className="arts-assets hostel-mess-plan" aria-labelledby="hostel-mess-plan-title">
    <header className="arts-assets-heading">
      <div>
        <h2 id="hostel-mess-plan-title">Mess planning</h2>
        {data && <p>{data.date===data.today?'Today · ':''}<time dateTime={data.date}>
          {dateLabel(data.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}
        </time></p>}
      </div>
      <div className="arts-asset-controls hostel-mess-plan-date">
        <Field label="Menu date"><input type="date" value={date} min="0001-01-01" max="9999-12-31"
          onChange={event=>{if (event.target.validity.valid) selectDate(event.target.value)}}/></Field>
        {selectedDate && <button type="button" className="text-button" onClick={()=>selectDate('')}>Today</button>}
      </div>
    </header>
    {notice && <p role="status" className="arts-assets-message">{notice}</p>}
    {loading && !data && <p role="status" className="arts-assets-message">Loading menus…</p>}
    {error && <p role="alert" className="error">{error}{' '}
      <button type="button" className="text-button" onClick={reload}>Retry</button></p>}
    {data && !data.campuses.length && <p className="arts-assets-message">Ask School Admin to assign you to a campus.</p>}
    {data?.campuses.map(item=><section className="hostel-menu-campus" key={item.id} aria-label={item.name}>
      <h3>{item.name}</h3>
      <ul className="hostel-menu-meals">
        {meals.map(([meal,label])=>{
          const menu=menus.get(item.id+':'+meal);
          return <li key={meal} className="hostel-menu-meal">
            <h4>{label}</h4>
            {menu?<p className="hostel-menu-text">{menu.menu}</p>:<p className="muted">No menu planned.</p>}
            {canEdit && <button type="button" className="button"
              aria-label={(menu?'Edit ':'Plan ')+label.toLowerCase()+' for '+item.name}
              onClick={()=>{setNotice('');setEditor({campus:item,meal,date:data.date,menu:menu?.menu??'',revision:menu?.revision??0})}}>
              {menu?'Edit menu':'Plan menu'}
            </button>}
          </li>;
        })}
      </ul>
    </section>)}
    {editor && <MenuEditor workspaceId={workspaceId} editor={editor}
      onClose={()=>{setEditor(undefined);reload()}} onSaved={()=>{
        setNotice(hostelMeals[editor.meal]+' menu saved.');
        setEditor(undefined);
        reload();
      }}/>}
  </section>;
}

function MenuEditor({workspaceId,editor,onClose,onSaved}:{
  workspaceId:string;editor:Editor;onClose:()=>void;onSaved:()=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const mealName=hostelMeals[editor.meal];
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const menu=String(new FormData(event.currentTarget).get('menu')??'').trim();
    if (!menu) {
      setError('Enter at least one dish.');
      return;
    }
    setBusy(true);setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        workspaceId,campusId:editor.campus.id,date:editor.date,meal:editor.meal,menu,revision:editor.revision,
      })});
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The menu could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={(editor.revision?'Edit ':'Plan ')+mealName.toLowerCase()} eyebrow="" className="arts-asset-editor hostel-editor"
    closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context"><strong>{editor.campus.name}</strong>{' · '}
          <time dateTime={editor.date}>{dateLabel(editor.date,{weekday:'long',day:'numeric',month:'short',year:'numeric'})}</time>
        </p>
        <Field label={mealName+' dishes'} hint="Put each dish on a new line.">
          <textarea name="menu" rows={6} maxLength={1000} required defaultValue={editor.menu}/>
        </Field>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="arts-asset-form-actions">
          <button className="button" type="button" onClick={onClose}>Cancel</button>
          <button className="button primary" type="submit">{busy?'Saving…':'Save menu'}</button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
