'use client';
import {normalizePhoneInput,limitNationalDigits} from '@/shared/lib/phone-input';
import {useState} from 'react';
import {getCountries,getCountryCallingCode,parsePhoneNumberFromString,type CountryCode} from 'libphonenumber-js/min';
import {CircleAlert} from 'lucide-react';
import {MacSelect} from './mac-select';
import './phone-number-field.css';

const names=new Intl.DisplayNames(['en'],{type:'region'});
const countries=getCountries().sort((a,b)=>(names.of(a)||a).localeCompare(names.of(b)||b));
const countryOptions=countries.map(code=>({
 value:code,label:`${names.of(code)} +${getCountryCallingCode(code)}`,
 icon:<img src={'/country-flags/'+code+'.svg'} alt="" width="16" height="12" loading="lazy"/>,
}));

export function PhoneNumberField({value,onChange,error,disabled=false,label='School contact number',inputId='register-phone',required=false,variant='default'}:{value:string;onChange:(value:string)=>void;error?:string;disabled?:boolean;label?:string;inputId?:string;required?:boolean;variant?:'default'|'mac'}){
 const [country,setCountry]=useState<CountryCode>(()=>parsePhoneNumberFromString(value)?.country||'IN');
 const dial='+'+getCountryCallingCode(country);
 const national=(value.startsWith(dial)?value.slice(dial.length):value).replace(/\D/g,'');
 function updateNumber(raw:string){
  const next=normalizePhoneInput(raw,country);
  setCountry(next.country);
  onChange(next.digits?'+'+getCountryCallingCode(next.country)+' '+next.digits:'');
 }
 function chooseCountry(next:CountryCode){
  setCountry(next);
  const digits=limitNationalDigits(national,next);
  onChange(digits?'+'+getCountryCallingCode(next)+' '+digits:'');
 }
 const mac=variant==='mac';
 const errorId=inputId+'-error';
 return <div className={mac?'account-signup-field registration-field':'login-field phone-number-field'}><label id={inputId+'-label'} htmlFor={inputId}>{label}</label>
  <div className={mac?'account-signup-input registration-phone':'login-input phone-number-input'+(error?' invalid':'')}
   data-input-frame data-invalid={mac?!!error:undefined} role={mac?'group':undefined} aria-labelledby={mac?inputId+'-label':undefined}>
   {mac?<MacSelect label="Country code" ariaLabel={`Country code, ${names.of(country)} ${dial}`}
    options={countryOptions} value={country} onChange={code=>chooseCountry(code as CountryCode)} disabled={disabled}
    display={<><img src={'/country-flags/'+country+'.svg'} width="16" height="12" alt=""/><span>{dial}</span></>}/>
    :<div className="phone-country-picker">
    <span className="phone-country-display" aria-hidden="true"><img src={'/country-flags/'+country+'.svg'} alt="" width="22" height="15"/><span>{dial}</span><svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
    <select aria-label="Phone country and calling code" value={country} disabled={disabled} onChange={e=>chooseCountry(e.target.value as CountryCode)}>
     {countries.map(code=><option value={code} key={code}>{names.of(code)} (+{getCountryCallingCode(code)})</option>)}
    </select>
   </div>}
   <input id={inputId} name="phone" type="tel" inputMode={mac?'tel':'numeric'} autoComplete="tel-national" required={required} pattern={country==='IN'?'[0-9]{10}':'[0-9]+'} value={national} onChange={e=>updateNumber(e.target.value)} onPaste={e=>{e.preventDefault();const raw=e.clipboardData.getData('text');const input=e.currentTarget;updateNumber(raw.trim().startsWith('+')?raw:input.value.slice(0,input.selectionStart??0)+raw+input.value.slice(input.selectionEnd??input.value.length))}} placeholder={country==='IN'?'9876543210':'Phone number'} disabled={disabled} aria-invalid={!!error} aria-describedby={error?errorId:undefined}/>
  </div>
  {error&&<span className={mac?'account-signup-error registration-field-error':'login-field-error'} id={errorId}>{mac&&<CircleAlert size={14} aria-hidden="true"/>}{error}</span>}
 </div>
}
