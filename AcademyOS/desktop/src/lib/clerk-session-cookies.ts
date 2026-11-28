const sessionCookie=/^__(?:session|refresh|client_uat)(?:_[a-zA-Z0-9_-]+)?$/;

export function clerkSessionCookieNames(names:readonly string[]){
 return [...new Set(['__session','__refresh','__client_uat',...names.filter(name=>sessionCookie.test(name))])];
}

export function clearBrowserClerkSessionCookies(){
 const names=clerkSessionCookieNames(document.cookie.split(';').map(cookie=>cookie.trim().split('=')[0]));
 const hostname=window.location.hostname;
 const domains=[''];
 if(hostname!=='localhost'&&!/^\d+(?:\.\d+){3}$/.test(hostname)){
  const labels=hostname.split('.');
  for(let index=0;index<labels.length-1;index++)domains.push(labels.slice(index).join('.'));
 }
 for(const name of names){
  const value=name.startsWith('__client_uat')?'0':'';
  const age=value?'604800':'0';
  for(const domain of domains){
   document.cookie=name+'='+value+'; Path=/; Max-Age='+age+'; SameSite=Lax'+
    (domain?'; Domain='+domain:'')+(window.location.protocol==='https:'?'; Secure':'');
  }
 }
}
