'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {canteenAllergens,canteenMeals,type CanteenAllergen,type CanteenDish,type CanteenMeal,
  type CanteenSnapshot,type CanteenStockItem} from '@/features/canteen/lib/canteen';
import {dateLabel} from '@/features/teacher/lib/model';
import {WorkspaceSummary} from '@/features/staff-shell/components/role-dashboard/workspace-summary';
import {CanteenOrders} from './canteen-orders';
import {Badge,Field,Modal} from '@/shared/ui/primitives';
import {AppError,AppLoading,AppToast} from '@/shared/ui/workspace-data';
import {academicRequest,useAcademicResource} from '@/shared/hooks/use-academic-resource';
import '@/shared/styles/department-surface.css';
import './canteen.css';

const endpoint='/api/staff/canteen';
const meals=Object.entries(canteenMeals) as [CanteenMeal,string][];
const allergens=Object.entries(canteenAllergens) as [CanteenAllergen,string][];
const dateFormat={weekday:'long',day:'numeric',month:'short',year:'numeric'} as const;
const quantityFormat=new Intl.NumberFormat('en-IN',{maximumFractionDigits:3});

type Editor = {campusId: string; campusName: string; id: string; revision: number} & (
  {kind: 'dish'; date: string; meal: CanteenMeal; dish?: CanteenDish} |
  {kind: 'stock'; item?: CanteenStockItem}
);

export function Canteen({workspaceId}:{workspaceId:string}) {
  const [campus,setCampus]=useState('');
  const [date,setDate]=useState('');
  const [stockPage,setStockPage]=useState(0);
  const [editor,setEditor]=useState<Editor>();
  const [notice,setNotice]=useState('');
  const [lastScope,setLastScope]=useState<Pick<CanteenSnapshot,'campuses'|'today'>>();
  const params=new URLSearchParams({workspaceId,stockPage:String(stockPage)});
  if (campus) params.set('campus',campus);
  if (date) params.set('date',date);
  const {data,error,loading,reload}=useAcademicResource<CanteenSnapshot>(endpoint+'?'+params,true);
  const scope=data??(loading?lastScope:undefined);
  const campusId=data?.campusId??(campus||scope?.campuses[0]?.id);
  const selected=scope?.campuses.find(item=>item.id===campusId);
  const menuDate=data?.date??(date||scope?.today||'');
  const canEdit=Boolean(data && selected && !loading && !error);

  useEffect(()=>{
    if (data) setLastScope({campuses:data.campuses,today:data.today});
  },[data]);

  function changeCampus(next:string) {
    setCampus(next);
    setStockPage(0);
    setNotice('');
  }

  function changeDate(next:string) {
    setDate(next===data?.today?'':next);
    setNotice('');
  }

  function editDish(meal:CanteenMeal,dish?:CanteenDish) {
    if (!data || !selected || !canEdit) return;
    setNotice('');
    setEditor({kind:'dish',campusId:selected.id,campusName:selected.name,id:dish?.id??crypto.randomUUID(),
      revision:dish?.revision??0,date:data.date,meal,dish});
  }

  function editStock(item?:CanteenStockItem) {
    if (!data || !selected || !canEdit) return;
    setNotice('');
    setEditor({kind:'stock',campusId:selected.id,campusName:selected.name,id:item?.id??crypto.randomUUID(),
      revision:item?.revision??0,item});
  }

  return <div className="app-data-stack canteen">
    <WorkspaceSummary context="Canteen overview" title="Canteen"
      description="Manage orders, daily menus, and kitchen stock."
      action={scope && scope.campuses.length>0 && <Field label="Campus">
        <select value={selected?.id??''} onChange={event=>changeCampus(event.target.value)}>
          {scope.campuses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>}
      stats={[
        {label:'Dishes today',value:data?.counts.todayDishes??'—',note:'Across today’s meals',href:'#canteen-menu'},
        {label:'Allergen review pending',value:data?.counts.unreviewedToday??'—',note:'On today’s menu',href:'#canteen-menu',
          tone:data?.counts.unreviewedToday?'warning':'neutral'},
        {label:'Stock items',value:data?.counts.stockItems??'—',note:'In this campus register',href:'#canteen-stock'},
        {label:'Low stock',value:data?.counts.lowStock??'—',note:'At or below reorder point',href:'#canteen-stock',
          tone:data?.counts.lowStock?'critical':'neutral'},
      ]}/>
    <AppToast message={notice||undefined}/>
    {loading && !data && <AppLoading label="Loading Canteen records…" variant="skeleton"/>}
    {error && <AppError message={<>{error}{campus && <> <button type="button" className="text-button"
      onClick={()=>changeCampus('')}>Use my assigned campus</button></>}</>} onRetry={reload}/>}
    {data && !selected && <p className="canteen-feedback">Ask School Admin to assign you to a campus.</p>}
    {selected && scope && <>
      <CanteenOrders key={selected.id} workspaceId={workspaceId} campus={selected}
        suggestions={data && data.date===data.today?[...new Set(data.dishes.map(dish=>dish.name))]:[]}/>
      <div className="canteen-lower">
      <section id="canteen-menu" className="arts-assets canteen-menu" aria-labelledby="canteen-menu-title" aria-busy={loading}>
        <header className="arts-assets-heading">
          <div>
            <h2 id="canteen-menu-title">Daily menu</h2>
            <p>{menuDate===scope.today?'Today · ':''}<time dateTime={menuDate}>{dateLabel(menuDate,dateFormat)}</time></p>
          </div>
          <div className="arts-asset-controls canteen-date">
            <Field label="Menu date">
              <input type="date" min="0001-01-01" max="9999-12-31" value={menuDate}
                onChange={event=>{if (event.target.validity.valid) changeDate(event.target.value)}}/>
            </Field>
            {date && <button type="button" className="button" onClick={()=>changeDate('')}>Today</button>}
          </div>
        </header>
        {data && <div className="canteen-meals">
          {meals.map(([meal,label])=>{
            const dishes=data.dishes.filter(dish=>dish.meal===meal);
            return <section className="canteen-meal" key={meal} aria-label={label}>
              <header>
                <h3>{label}</h3>
                <button type="button" className="button" aria-label={'Add '+label.toLowerCase()+' dish'}
                  disabled={!canEdit} onClick={()=>editDish(meal)}>Add dish</button>
              </header>
              {dishes.length===0 ? <p className="muted">No dishes planned.</p> :
                <ul className="canteen-dishes">{dishes.map(dish=><li key={dish.id}>
                  <div>
                    <strong>{dish.name}</strong>
                    <div className="canteen-labels">
                      {dish.allergens===null ? <Badge tone="sand">Allergens awaiting review</Badge> :
                        dish.allergens.length>0 ? dish.allergens.map(key=><Badge key={key} tone="sand">{canteenAllergens[key]}</Badge>) :
                        <span className="muted">No allergens listed</span>}
                    </div>
                  </div>
                  <button type="button" className="text-button" aria-label={'Edit '+dish.name}
                    disabled={!canEdit} onClick={()=>editDish(meal,dish)}>Edit</button>
                </li>)}</ul>}
            </section>;
          })}
        </div>}
      </section>
      <section id="canteen-stock" className="arts-assets canteen-stock-panel" aria-labelledby="canteen-stock-title" aria-busy={loading}>
        <header className="arts-assets-heading">
          <div><h2 id="canteen-stock-title">Stock register</h2><p>{selected.name} · low stock first</p></div>
          <button type="button" className="button" disabled={!canEdit} onClick={()=>editStock()}>Add stock item</button>
        </header>
        {data && data.stock.length===0 && <p className="arts-assets-message">
          {stockPage?'No more items on this page.':'Add an item to start tracking stock at this campus.'}
        </p>}
        <ul className="canteen-stock">{data && [...data.stock].sort((a,b)=>
          Number(b.quantity<=b.minimum)-Number(a.quantity<=a.minimum)).map(item=><li key={item.id}
          data-low={item.quantity<=item.minimum || undefined}>
          <div className="canteen-stock-name">
            <strong>{item.name}</strong>
            {item.quantity<=item.minimum && <Badge tone="sand">{item.quantity===0?'Out of stock':'Low stock'}</Badge>}
          </div>
          <div><span>On hand</span><strong>{quantityFormat.format(item.quantity)} {item.unit}</strong></div>
          <div><span>Reorder at</span><strong>{quantityFormat.format(item.minimum)} {item.unit}</strong></div>
          <button type="button" className="button" aria-label={'Update stock for '+item.name}
            disabled={!canEdit} onClick={()=>editStock(item)}>Update stock</button>
        </li>)}</ul>
        {data && (stockPage>0 || data.hasMoreStock) && <nav className="arts-assets-pagination" aria-label="Stock pages">
          <button className="button" type="button" disabled={loading || !stockPage}
            onClick={()=>setStockPage(page=>page-1)}>Previous</button>
          <span>Page {stockPage+1}</span>
          <button className="button" type="button" disabled={loading || !data.hasMoreStock}
            onClick={()=>setStockPage(page=>page+1)}>Next</button>
        </nav>}
      </section>
      </div>
    </>}
    {editor && <CanteenEditor workspaceId={workspaceId} editor={editor}
      onClose={()=>{setEditor(undefined);reload()}} onSaved={message=>{
        setEditor(undefined);
        setNotice(message);
        reload();
      }}/>}
  </div>;
}

function CanteenEditor({workspaceId,editor,onClose,onSaved}:{
  workspaceId:string;editor:Editor;onClose:()=>void;onSaved:(message:string)=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [confirmArchive,setConfirmArchive]=useState(false);
  const [reviewed,setReviewed]=useState(editor.kind==='dish' && editor.dish?.allergens!=null);
  const isDish=editor.kind==='dish';
  const label=isDish?'dish':'stock item';
  const existing=isDish?editor.dish:editor.item;

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields=new FormData(event.currentTarget);
    const values=confirmArchive ? {} : isDish ? {
      name:fields.get('name'),meal:fields.get('meal'),allergens:reviewed?fields.getAll('allergens'):null,
    } : {
      name:fields.get('name'),unit:fields.get('unit'),
      quantity:Number(fields.get('quantity')),minimum:Number(fields.get('minimum')),
    };
    setBusy(true);
    setError('');
    try {
      await academicRequest(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId,campusId:editor.campusId,id:editor.id,revision:editor.revision,
          kind:editor.kind,archive:confirmArchive,...(isDish?{date:editor.date}:{}),...values})});
      onSaved(confirmArchive?(isDish?'Dish removed.':'Stock item archived.'):(isDish?'Menu saved.':'Stock saved.'));
    } catch (caught) {
      setError(caught instanceof Error?caught.message:'The Canteen record could not be saved.');
    } finally {setBusy(false)}
  }

  return <Modal title={confirmArchive?(isDish?'Remove dish':'Archive stock item'):(existing?'Edit ':'Add ')+label}
    eyebrow="" className="arts-asset-editor canteen-editor" closeOnBackdrop={!busy} onClose={()=>{if (!busy) onClose()}}>
    <form className="modal-body" onSubmit={save}>
      <fieldset disabled={busy}>
        <p className="arts-asset-context">
          <strong>{editor.campusName}</strong>
          {isDish && <> · <time dateTime={editor.date}>{dateLabel(editor.date,dateFormat)}</time></>}
        </p>
        <div hidden={confirmArchive}>
          <fieldset disabled={confirmArchive}>
            <Field label={isDish?'Dish name':'Item name'}>
              <input name="name" required maxLength={100} defaultValue={existing?.name}/>
            </Field>
            {isDish ? <>
              <Field label="Meal"><select name="meal" defaultValue={editor.meal}>
                {meals.map(([key,name])=><option key={key} value={key}>{name}</option>)}
              </select></Field>
              <label className="canteen-check">
                <input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)}/>
                Allergen information reviewed
              </label>
              <fieldset className="canteen-allergen-options" hidden={!reviewed} disabled={!reviewed}>
                <legend>Allergens in this dish</legend>
                {allergens.map(([key,name])=><label className="canteen-check" key={key}>
                  <input type="checkbox" name="allergens" value={key} defaultChecked={editor.dish?.allergens?.includes(key)}/>
                  {name}
                </label>)}
              </fieldset>
            </> : <>
              <Field label="Unit"><input name="unit" required maxLength={32} placeholder="e.g. kg, litres, packs"
                defaultValue={editor.item?.unit}/></Field>
              <div className="arts-asset-fields">
                <Field label="Quantity on hand"><input name="quantity" type="number" min="0" max="999999999.999"
                  step="0.001" required defaultValue={editor.item?.quantity}/></Field>
                <Field label="Reorder point"><input name="minimum" type="number" min="0" max="999999999.999"
                  step="0.001" required defaultValue={editor.item?.minimum}/></Field>
              </div>
            </>}
          </fieldset>
        </div>
        {confirmArchive && <p>Remove <strong>{existing?.name}</strong> from {isDish?'this day’s menu':'the active stock register'}?</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="arts-asset-form-actions">
          {existing && !confirmArchive && <button type="button" className="text-button canteen-remove"
            onClick={()=>{setConfirmArchive(true);setError('')}}>{isDish?'Remove dish':'Archive item'}</button>}
          <button type="button" className="button" onClick={()=>{
            if (confirmArchive) {setConfirmArchive(false);setError('')}
            else onClose();
          }}>{confirmArchive?'Back':'Cancel'}</button>
          <button type="submit" className="button primary">
            {busy?'Saving…':confirmArchive?(isDish?'Remove dish':'Archive item'):(isDish?'Save dish':'Save stock')}
          </button>
        </div>
      </fieldset>
    </form>
  </Modal>;
}
