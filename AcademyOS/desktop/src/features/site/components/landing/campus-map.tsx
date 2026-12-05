'use client';

import {useState} from 'react';
import {DashIcon as Icon} from '@/shared/ui/dashboard-icons';
import './campus-map.css';

import {campus} from './campus-3d/demo';
const mapPins={hall:{x:140,y:92,icon:'school'},science:{x:418,y:83,icon:'flask'},library:{x:115,y:249,icon:'book'},arts:{x:311,y:268,icon:'palette'},sports:{x:526,y:232,icon:'people'}};
const locations=campus.map(building=>({...building,...mapPins[building.id]}));

// The roof, pitch and marker coordinates share the same 640 by 360 site plan.
function SitePlan(){
  return <svg viewBox="0 0 640 360" aria-hidden="true" className="cm-plan">
    <rect width="640" height="360" fill="var(--cm-grass)"/>
    <path d="M-18 44 Q158 -3 270 22 T665 10 M-15 329 Q125 296 216 323 T659 340" fill="none" stroke="var(--cm-grove)" strokeWidth="23"/>
    <g fill="none" stroke="var(--cm-path)" strokeWidth="11" strokeLinejoin="round">
      <path d="M-10 173 H650 M249 -10 V367 M140 92 V173 M418 83 V173 M115 249 V173 M311 268 V173 M524 232 V173"/>
      <circle cx="249" cy="173" r="24"/>
    </g>
    <circle cx="249" cy="173" r="12" fill="var(--cm-grove)"/>
    {[[140,92,140,61],[418,83,145,63],[115,249,114,58],[311,268,94,61]].map(([x,y,w,h])=>
      <g key={x} transform={`translate(${x} ${y}) rotate(-9)`}>
        <rect x={-w/2+5} y={-h/2+7} width={w} height={h} rx="3" fill="var(--cm-shadow)"/>
        <rect x={-w/2} y={-h/2} width={w} height={h} rx="3" fill="var(--cm-roof)" stroke="var(--cm-eave)" strokeWidth="1.25"/>
        <path d={`M${-w/2} ${-h/2} l19 ${h/2} -19 ${h/2} M${w/2} ${-h/2} l-19 ${h/2} 19 ${h/2} M${-w/2+19} 0 H${w/2-19}`} fill="none" stroke="var(--cm-eave)"/>
      </g>)}
    <g transform="translate(526 232) rotate(-9)" fill="none" stroke="var(--cm-stripe)">
      <rect x="-73" y="-48" width="146" height="96" rx="23" fill="var(--cm-track)" stroke="none"/>
      <rect x="-67" y="-42" width="134" height="84" rx="19"/>
      <rect x="-51" y="-29" width="102" height="58" fill="var(--cm-grove)"/>
      <path d="M0 -29 V29 M-51 -12 h10 v24 h-10 M51 -12 h-10 v24 h10"/><circle r="10"/>
    </g>
    {[[48,47],[72,30],[297,56],[316,44],[553,75],[53,202],[189,294],[209,307],[603,293]].map(([x,y])=>
      <g key={x}><circle cx={x} cy={y} r="10" fill="var(--cm-grove)"/><circle cx={x-2} cy={y-2} r="6" fill="var(--cm-leaf)"/></g>)}
  </svg>;
}

export function CampusMap(){
  const [selected,setSelected]=useState(0);
  const place=locations[selected];
  return <section className="cm" aria-label="Interactive campus map">
    <header className="cm-header"><div><Icon name="school" size={20}/><strong>Greenfield School</strong></div><small>Sample campus</small></header>
    <div className="cm-layout"><div className="cm-map" role="group" aria-label="Choose a campus location">
      <SitePlan/>
      {locations.map((location,index)=><button key={location.name} type="button" className="cm-pin" style={{left:location.x/640*100+'%',top:location.y/360*100+'%'}} aria-label={location.name} aria-pressed={index===selected} aria-controls="campus-location-details" onClick={()=>setSelected(index)}>
        <i><Icon name={location.icon} size={17}/></i><span>{location.name}</span>
      </button>)}
    </div><aside id="campus-location-details" aria-live="polite" aria-atomic="true">
      <div key={place.name} className="cm-details"><h2>{place.name}</h2><h3>Departments</h3><ul className="cm-depts">{place.departments.map(d=><li key={d}>{d}</li>)}</ul>
        <h3>People</h3><ul className="cm-people">{place.people.map(([name,role])=><li key={name}><i aria-hidden="true">{name.split(' ').map(n=>n[0]).join('')}</i><div><strong>{name}</strong><small>{role}</small></div></li>)}</ul>
      </div></aside></div>
  </section>;
}
