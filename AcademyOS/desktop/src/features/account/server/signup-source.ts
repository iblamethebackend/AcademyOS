import {isIP} from 'node:net';

export function signupSource(headers:Headers,origin:string) {
 const header=process.env.VERCEL==='1'?'x-vercel-forwarded-for':process.env.TRUSTED_SIGNUP_IP_HEADER?.trim();
 const ip=header?headers.get(header)?.trim():undefined;
 if(ip&&isIP(ip))return ip;
 if(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname))return 'loopback';
 return null;
}
