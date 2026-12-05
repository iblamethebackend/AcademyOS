'use client';

import {useEffect,useState} from 'react';

/** `value`, settled for `delay` ms. Search boxes use it so the server is queried once typing pauses, not per keystroke. */
export function useDebouncedValue<T>(value:T, delay=250) {
  const [settled,setSettled] = useState(value);
  useEffect(()=>{
    if (Object.is(settled,value)) return;
    const timer = window.setTimeout(()=>setSettled(value),delay);
    return ()=>window.clearTimeout(timer);
  },[value,delay,settled]);
  return settled;
}
