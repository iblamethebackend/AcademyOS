(()=>{
 'use strict';
 const root=document.documentElement,menu=document.querySelector('.menu-toggle'),navigation=document.querySelector('#navigation');
 const preference=matchMedia('(prefers-reduced-motion: reduce)'),motionToggle=document.querySelector('.motion-toggle');
 let motionOff=false;
 try{motionOff=localStorage.getItem('academyos.reduce-motion')==='true'}catch{}
 function syncMotion(){root.classList.toggle('motion-paused',motionOff||preference.matches);motionToggle.setAttribute('aria-pressed',String(motionOff||preference.matches));motionToggle.textContent=motionOff||preference.matches?'Motion reduced':'Reduce motion'}
 syncMotion();preference.addEventListener('change',syncMotion);
 motionToggle.addEventListener('click',()=>{motionOff=!motionOff;try{localStorage.setItem('academyos.reduce-motion',String(motionOff))}catch{}syncMotion()});
 function closeMenu(){menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation');navigation.classList.remove('open')}
 menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');navigation.classList.toggle('open',open)});
 navigation.querySelectorAll('a').forEach(link=>link.addEventListener('click',closeMenu));
 const dialog=document.querySelector('#quick-actions'),trigger=document.querySelector('.quick-trigger');
 trigger.addEventListener('click',()=>dialog.showModal());
 document.querySelector('[data-close-command]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog){const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close()}});
 dialog.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>dialog.close()));
 document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(dialog.open)dialog.close();else dialog.showModal()}if(event.key==='Escape'&&navigation.classList.contains('open')){closeMenu();menu.focus()}});
 document.querySelectorAll('[data-route]').forEach(link=>link.addEventListener('click',event=>{const path=link.getAttribute('data-route');if(path!=='/login'&&path!=='/register-school')return;event.preventDefault();if(window.parent!==window)window.parent.postMessage({type:'academyos:navigate',path},'*');else location.assign(path)}));
 // Each section enters once. No element is hidden while waiting for JavaScript.
 let observer;
 if('IntersectionObserver' in window){observer=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;if(!root.classList.contains('motion-paused'))entry.target.classList.add('reveal-enter');observer.unobserve(entry.target)}},{threshold:.08});document.querySelectorAll('[data-reveal]').forEach(element=>observer.observe(element))}
 const progress=document.querySelector('.page-progress');let frame=0;
 function paintProgress(){frame=0;const range=root.scrollHeight-innerHeight;progress.style.transform='scaleX('+Math.max(0,Math.min(1,scrollY/Math.max(1,range)))+')'}
 function scheduleProgress(){if(!frame)frame=requestAnimationFrame(paintProgress)}
 addEventListener('scroll',scheduleProgress,{passive:true});addEventListener('resize',scheduleProgress,{passive:true});paintProgress();
 addEventListener('pagehide',()=>{observer?.disconnect();if(frame)cancelAnimationFrame(frame);preference.removeEventListener('change',syncMotion);removeEventListener('scroll',scheduleProgress);removeEventListener('resize',scheduleProgress)},{once:true});
})();
