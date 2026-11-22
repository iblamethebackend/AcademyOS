// From Uiverse.io by narmesh_sah - https://uiverse.io/narmesh_sah/wicked-badger-71
// MIT License, Copyright (c) Julia Miocene - https://codepen.io/miocene/pen/WNLQKEJ
import type {CSSProperties} from 'react';
import './rainbow-loader.css';

const dots=Array.from({length:100},(_,index)=>({
 '--rainbow-index':index+1,
}) as CSSProperties);

export function RainbowLoader({size='screen'}:{size?:'screen'|'section'|'inline'}){
 return <span className="academy-rainbow-loader" data-size={size} aria-hidden="true">
  {dots.map((style,index)=><span className="academy-rainbow-loader__dot" key={index} style={style}/>)}
 </span>;
}
