// From Uiverse.io by narmesh_sah - https://uiverse.io/narmesh_sah/wicked-badger-71
// MIT License, Copyright (c) Julia Miocene - https://codepen.io/miocene/pen/WNLQKEJ
import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,Platform,StyleSheet,View} from 'react-native';

const count=100;
const turns=6;
const size=88;
const dotSize=6.4;
const ease=Easing.bezier(.42,0,.58,1);
const frames=Array.from({length:33},(_,frame)=>frame/32);
const dots=Array.from({length:count},(_,index)=>{
 const offset=(index+1)/count;
 const phases=frames.map(frame=>(frame+offset)%1);
 return {
  rotation:`${offset*turns*360}deg` as const,
  color:`hsl(${(offset*turns*360)%360}, 100%, 70%)`,
  radii:phases.map(phase=>40-32*ease(phase)),
  scales:phases.map(phase=>phase<.25?ease(phase*4):phase<=.5?1:1-ease((phase-.5)*2)),
 };
});

export function RainbowLoader(){
 const [animated,setAnimated]=useState(false);
 const progress=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  let active=true;
  const motion=AccessibilityInfo.addEventListener('reduceMotionChanged',value=>setAnimated(!value));
  void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active)setAnimated(!value)},()=>{});
  return ()=>{active=false;motion.remove()};
 },[]);
 useEffect(()=>{
  if(!animated)return;
  const loop=Animated.loop(Animated.timing(progress,{
   toValue:1,duration:6000,easing:Easing.linear,useNativeDriver:Platform.OS!=='web',
  }));
  loop.start();
  return ()=>{loop.stop();progress.setValue(0)};
 },[animated,progress]);

 return <View style={styles.loader} accessible accessibilityRole="progressbar" accessibilityLabel="Loading AcademyOS">
  {dots.map((dot,index)=><View key={index} style={[styles.arm,{transform:[{rotate:dot.rotation}]}]}>
   <Animated.View style={[
    styles.dot,{backgroundColor:dot.color,transform:[
     {translateY:animated?progress.interpolate({inputRange:frames,outputRange:dot.radii}):27},
     {scale:animated?progress.interpolate({inputRange:frames,outputRange:dot.scales}):1},
    ]},
   ]}/>
  </View>)}
 </View>;
}

const styles=StyleSheet.create({
 loader:{width:size,height:size},
 arm:{position:'absolute',top:(size-dotSize)/2,left:(size-dotSize)/2,width:dotSize,height:dotSize},
 dot:{width:dotSize,height:dotSize,borderRadius:dotSize/2},
});
