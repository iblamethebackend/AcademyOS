'use client';
import {useState} from 'react';
import {CircleAlert} from 'lucide-react';
import {schoolBoardGroups} from '@/features/account/lib/school-boards';
import {MacSelect} from '@/shared/ui/mac-select';

const other={value:'Other',label:'Other - enter board / curriculum'};
const boardOptions=[...schoolBoardGroups.flatMap(group=>group.options.map(([value,label])=>({value,label}))),other];

export function SchoolBoardField({value,onChange,error,disabled,variant='default'}:{value:string;onChange:(value:string)=>void;error?:string;disabled?:boolean;variant?:'default'|'mac'}){
 const [custom,setCustom]=useState(!schoolBoardGroups.some(g=>g.options.some(([id])=>id===value)));
 function choose(board:string){
  setCustom(board==='Other');
  onChange(board==='Other'?'':board);
 }
 if(variant==='mac')return <div className="account-signup-field registration-field registration-board">
  <label htmlFor="register-board">Board / curriculum</label>
  <div className="account-signup-input" data-invalid={!!error&&!custom}>
   <MacSelect id="register-board" label="Board / curriculum" options={boardOptions} value={custom?'Other':value}
    onChange={choose} disabled={disabled} invalid={!!error&&!custom} describedBy={error&&!custom?'error-board':undefined}/>
  </div>
  {custom&&<div className="account-signup-field registration-field">
   <label htmlFor="register-custom-board">Board / curriculum name</label>
   <div className="account-signup-input" data-invalid={!!error}>
    <input id="register-custom-board" value={value} onChange={e=>onChange(e.target.value)} maxLength={120}
     placeholder="Enter your board or curriculum" disabled={disabled} aria-invalid={!!error} aria-describedby={error?'error-board':undefined}/>
   </div>
  </div>}
  {error&&<span id="error-board" className="account-signup-error registration-field-error"><CircleAlert size={14} aria-hidden="true"/>{error}</span>}
 </div>;
 return <div className="login-field"><label htmlFor="register-board">Board / curriculum</label><div className={'login-input'+(error?' invalid':'')}><select id="register-board" value={custom?'Other':value} disabled={disabled} aria-invalid={!!error} aria-describedby={error?'error-board':undefined} onChange={e=>{setCustom(e.target.value==='Other');onChange(e.target.value==='Other'?'':e.target.value)}}>{schoolBoardGroups.map(group=><optgroup key={group.label} label={group.label}>{group.options.map(([id,label])=><option key={id} value={id}>{label}</option>)}</optgroup>)}<option value="Other">Other - enter board / curriculum</option></select></div>{custom&&<><label htmlFor="register-custom-board">Board / curriculum name</label><div className="login-input"><input id="register-custom-board" value={value} onChange={e=>onChange(e.target.value)} maxLength={120} placeholder="Enter your board or curriculum" disabled={disabled} aria-invalid={!!error} aria-describedby={error?'error-board':undefined}/></div></>}{error&&<span id="error-board" className="login-field-error">{error}</span>}</div>
}
