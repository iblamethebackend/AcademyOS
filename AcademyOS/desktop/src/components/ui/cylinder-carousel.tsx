// Adapted from VengeanceUI's MIT-licensed CylinderCarousel.
// https://github.com/Ashutoshx7/VengeanceUI/blob/main/src/components/ui/cylinder-carousel.tsx
import Image from 'next/image';
import type {CSSProperties} from 'react';
import './cylinder-carousel.css';

type CarouselImage={src:string;alt?:string};

export function CylinderCarousel({images,paused=false,animationDuration=32}:{
 images:readonly CarouselImage[];
 paused?:boolean;
 animationDuration?:number;
}){
 const style={
  '--cylinder-count':images.length,
  '--cylinder-duration':animationDuration+'s',
 } as CSSProperties;

 return <div className="academy-cylinder" data-paused={paused} style={style}>
  <div className="academy-cylinder__track">
   {images.map(({src,alt},index)=><Image className="academy-cylinder__card"
    key={index} src={src} alt={alt??''} width={224} height={320} sizes="(max-width: 620px) 115px, 224px"
    loading="eager" style={{'--cylinder-index':index} as CSSProperties}/>)}
  </div>
 </div>;
}
