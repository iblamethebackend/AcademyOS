'use client';

import dynamic from 'next/dynamic';
import {useRouter} from 'next/navigation';
import {Children,Component,isValidElement,useEffect,useId,useRef,useState,type MouseEventHandler,type ReactElement,type ReactNode} from 'react';
import {CircleButtons} from '@designcodeio/threeui/components/CircleButtons';
import '@designcodeio/threeui/style.css';
import './threeui-visuals.css';

const OrbitalSphere=dynamic(()=>import('@designcodeio/threeui/components/OrbitalSphereBackground').then(module=>module.OrbitalSphereBackground),{ssr:false});

/** Official ThreeUI Community renderers; palette and layout are AcademyOS adaptations. */
export const threeUiComponents={
  visual:'OrbitalSphereBackground',
  button:'CircleButtons',
  source:'https://github.com/MengTo/threeui',
  version:'1.2.0',
} as const;

class VisualBoundary extends Component<{children:ReactNode;onFailure:()=>void},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onFailure()}
  render(){return this.state.failed?null:this.props.children}
}

/** A decorative canvas only runs while visible; reduced motion uses the SVG artwork. */
export function LandingVisual({mode='dark',className='',paused=false}:{mode?:'light'|'dark';className?:string;paused?:boolean}){
  const host=useRef<HTMLDivElement>(null),reduced=useRef(true);
  const graphicId=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const [active,setActive]=useState(false),[failed,setFailed]=useState(false);
  useEffect(()=>{
    const element=host.current;if(!element)return;
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    let visible=false;
    const sync=()=>{reduced.current=preference.matches||paused;setActive(visible&&!document.hidden&&!preference.matches&&!paused)};
    const observer=new IntersectionObserver(([entry])=>{visible=!!entry?.isIntersecting;sync()},{threshold:.05});
    observer.observe(element);preference.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);sync();
    return()=>{observer.disconnect();preference.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)};
  },[paused]);
  function resetPointer(){host.current?.style.setProperty('--tu-pointer-x','0px');host.current?.style.setProperty('--tu-pointer-y','0px')}
  return <div ref={host} className={'threeui-landing-visual '+className} data-mode={mode} data-active={active&&!failed&&!paused} aria-hidden="true" onPointerMove={event=>{
    if(reduced.current||event.pointerType==='touch')return;
    const box=event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--tu-pointer-x',((event.clientX-box.left)/box.width-.5)*12+'px');
    event.currentTarget.style.setProperty('--tu-pointer-y',((event.clientY-box.top)/box.height-.5)*12+'px');
  }} onPointerLeave={resetPointer}>
    <svg className="threeui-visual-fallback" viewBox="0 0 600 600" fill="none">
      <defs><radialGradient id={graphicId+'-glow'}><stop stopColor="#cdeea2" stopOpacity=".25"/><stop offset="1" stopColor="#a8dc77" stopOpacity="0"/></radialGradient><linearGradient id={graphicId+'-stroke'} x1="150" y1="120" x2="450" y2="490"><stop stopColor="#deedb5" stopOpacity=".8"/><stop offset="1" stopColor="#7caf58" stopOpacity=".08"/></linearGradient></defs>
      <circle cx="300" cy="300" r="265" fill={`url(#${graphicId}-glow)`}/>
      <g stroke={`url(#${graphicId}-stroke)`} strokeWidth=".8"><circle cx="300" cy="300" r="193"/><ellipse cx="300" cy="300" rx="193" ry="84" transform="rotate(-25 300 300)"/><ellipse cx="300" cy="300" rx="193" ry="84" transform="rotate(35 300 300)"/><ellipse cx="300" cy="300" rx="83" ry="193" transform="rotate(24 300 300)"/><ellipse cx="300" cy="300" rx="193" ry="123" transform="rotate(-55 300 300)"/></g>
      <g fill="#c7e899"><circle cx="124" cy="220" r="4"/><circle cx="443" cy="194" r="3"/><circle cx="405" cy="450" r="4"/><circle cx="202" cy="456" r="2.5"/><circle cx="317" cy="108" r="2.5"/><circle cx="481" cy="330" r="2"/></g>
      <circle cx="300" cy="300" r="49" fill="#d2e9b0" fillOpacity=".035" stroke="#cce7a3" strokeOpacity=".35"/>
      <path d="M276 282c9 0 17 2 24 9 7-7 15-9 24-9v34c-9 0-17 2-24 9-7-7-15-9-24-9v-34Zm24 9v34" stroke="#d6edb1" strokeWidth="2.5" strokeLinejoin="round"/>
    </svg>
    {active&&!failed&&!paused&&<VisualBoundary onFailure={()=>setFailed(true)}><div className="threeui-visual-renderer"><OrbitalSphere hue={-170} speed={.32} scale={1.38} particleSize={.012} particleOpacity={.78} orbitOpacity={.36} haloOpacity={.3}/></div></VisualBoundary>}
  </div>;
}

type ThreeUiButtonProps={
  children?:ReactNode;
  href?:string;
  onClick?:MouseEventHandler<HTMLButtonElement>;
  className?:string;
  mode?:'light'|'dark';
  ariaLabel?:string;
  disabled?:boolean;
};

/** The native CircleButtons control is shaped as a pill; its original layers remain intact. */
export function ThreeUiButton({children='Explore',href,onClick,className='',mode='light',ariaLabel,disabled=false}:ThreeUiButtonProps){
  const router=useRouter();
  function textOf(node:ReactNode):string{let text='';Children.forEach(node,child=>{if(typeof child==='string'||typeof child==='number')text+=child;else if(isValidElement(child))text+=textOf((child as ReactElement<{children?:ReactNode}>).props.children)});return text}
  const label=ariaLabel||textOf(children).trim()||'Explore AcademyOS';
  return <div className={'threeui-action '+className} data-mode={mode}>
    <CircleButtons variant="plus" mode={mode} ariaLabel={label} disabled={disabled} className="threeui-action-control" onClick={event=>{
      onClick?.(event);if(event.defaultPrevented||!href)return;
      if(href.startsWith('#')){
        document.getElementById(href.slice(1))?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      }else router.push(href);
    }}/>
    <span className="threeui-action-label" aria-hidden="true">{children}</span>
  </div>;
}
