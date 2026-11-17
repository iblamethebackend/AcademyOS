export const invitationIdValid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export const invitationPasswordValid=(value:unknown):value is string=>typeof value==='string'&&value.length>=8&&value.length<=128&&/[a-z]/i.test(value)&&/[0-9]/.test(value);
export function invitationSite(){
 const url=new URL(process.env.APP_URL||'http://localhost:3000');
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Configure a secure public app URL.');
 return url.origin;
}
