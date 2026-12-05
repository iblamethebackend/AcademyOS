export const invitationIdValid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export const invitationPasswordValid=(value:unknown):value is string=>typeof value==='string'&&value.length>=8&&value.length<=128&&/[a-z]/i.test(value)&&/[0-9]/.test(value);
export class InvitationConfigurationError extends Error {
 constructor(public readonly code:string,message:string){super(message);this.name='InvitationConfigurationError'}
}
export function invitationSite(){
 const configured=process.env.APP_URL?.trim();
 if(!configured&&process.env.NODE_ENV==='production')throw new InvitationConfigurationError('INVITATION_APP_URL_MISSING','Set APP_URL=https://www.academy-os.live in Vercel Production, then redeploy.');
 let url:URL;
 try{url=new URL(configured||'http://localhost:3000')}catch{throw new InvitationConfigurationError('INVITATION_APP_URL_INVALID','APP_URL must be a full website address, such as https://www.academy-os.live. Update it in Vercel and redeploy.')}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||(url.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))throw new InvitationConfigurationError('INVITATION_APP_URL_INVALID','Set APP_URL to your public HTTPS website address, without a path, then redeploy.');
 return url.origin;
}
