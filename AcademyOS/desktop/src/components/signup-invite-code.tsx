'use client';

import {useId,useState} from 'react';
import {useRouter} from 'next/navigation';

export function SignupInviteCode({initialCode=''}:{initialCode?:string}) {
 const router=useRouter();
 const id=useId();
 const [show,setShow]=useState(!!initialCode);
 const [code,setCode]=useState(initialCode);
 const [saved,setSaved]=useState(!!initialCode);
 const [error,setError]=useState('');
 const [pending,setPending]=useState(false);
 async function save(codeToSave:string) {
  setPending(true);setError('');
  try{
   const response=await fetch('/api/account/invite',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:codeToSave})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error);
   setSaved(!!codeToSave);
   if(!codeToSave)setCode('');
   router.refresh();
  }catch(error){setError(error instanceof Error?error.message:'Could not save the code. Try again.')}
  finally{setPending(false)}
 }
 return <div className="signup-invite-disclosure">
  <button className="text-button" type="button" aria-expanded={show} aria-controls={id} onClick={()=>setShow(!show)}>Have an invite code?</button>
  <div id={id} hidden={!show} className="signup-invite-controls">
   <label htmlFor={id+'-code'}>School invite code</label>
   <input id={id+'-code'} name="signupInviteCode" type="text" autoComplete="off" spellCheck={false}
    placeholder="Enter your code" maxLength={36} value={code} onChange={event=>{setCode(event.target.value);setSaved(false)}} disabled={pending}/>
   <button type="button" className="button" disabled={pending||!code.trim()} onClick={()=>void save(code.trim())}>{pending?'Checking…':'Use code'}</button>
   {saved&&<button type="button" className="text-button" disabled={pending} onClick={()=>void save('')}>Remove code</button>}
   {saved?<p role="status">Code saved. Verify your email to continue.</p>:<p>Save the code before you continue.</p>}
   {error&&<p className="account-signup-error" role="alert">{error}</p>}
  </div>
 </div>;
}
