'use client';

import {Children,type ReactNode} from 'react';
import {motion,stagger,type Variants} from 'motion/react';

// Adapted from Motion Primitives Animated Group. See vendor/landing-ui-LICENSE.txt.
const container:Variants={visible:{transition:{delayChildren:stagger(.09)}}};
const item:Variants={
 hidden:{y:12,opacity:.9},
 visible:{y:0,opacity:1,transition:{duration:.42,ease:[.22,1,.36,1]}},
};

export function AnimatedGroup({children,className,paused,variants,initial=true}:{
 children:ReactNode;className:string;paused?:boolean;variants?:{container:Variants;item:Variants};initial?:boolean;
}){
 if(paused)return <div className={className}>{Children.map(children,child=><div>{child}</div>)}</div>;

 return <motion.div className={className} initial={initial?'hidden':false} animate="visible" variants={variants?.container??container}>
  {Children.map(children,child=><motion.div variants={variants?.item??item}>{child}</motion.div>)}
 </motion.div>;
}
