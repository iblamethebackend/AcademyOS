import Link from 'next/link';

export function BrandMark() {
 return <svg viewBox="0 0 47 41" width="34" height="30" fill="none" aria-hidden="true">
  <path fill="#BD563F" d="M2 38.5 9.4 24h15.3L17 39H3a.9.9 0 0 1-1-.5Z"/>
  <path fill="#E39171" d="m9.4 24 4.4-7.7h15.1L24.7 24Z"/>
  <path fill="#77947D" d="m21.3 2 14.9 0 8.7 37h-14L21.3 2Z"/>
  <path fill="#4F705C" d="m27 24.2 14.7.2 3.2 14.6H31Z"/>
 </svg>;
}

export function Brand({compact=false,href='/workspace'}:{compact?:boolean;href?:string}) {
 return <Link href={href} className={'academy-brand '+(compact?'compact':'')} aria-label={href==='/'?'AcademyOS home':'AcademyOS school workspace'}>
  <BrandMark/>
  <span><strong>Academy<span>OS</span></strong>{!compact&&<small>CAMPUS MANAGEMENT</small>}</span>
 </Link>;
}
