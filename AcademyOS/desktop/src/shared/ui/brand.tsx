import Link from 'next/link';

export function BrandMark() {
 return <svg viewBox="0 0 100 100" width="34" height="34" aria-hidden="true" focusable="false">
  <image href="/brand/academy-mark.svg" width="100" height="100"/>
 </svg>;
}

export function BrandWordmark() {
 return <strong className="academy-wordmark">Academy<span>OS</span></strong>;
}

export function Brand({compact=false,href='/workspace'}:{compact?:boolean;href?:string}) {
 return <Link href={href} className={'academy-brand '+(compact?'compact':'')} aria-label={href==='/'?'AcademyOS home':'AcademyOS school workspace'}>
  <BrandMark/>
  <span><BrandWordmark/>{!compact&&<small>School operating system</small>}</span>
 </Link>;
}
