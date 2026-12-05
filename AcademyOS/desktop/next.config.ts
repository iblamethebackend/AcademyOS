import type {NextConfig} from 'next';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
function revision(){
 if(process.env.VERCEL_GIT_COMMIT_SHA)return process.env.VERCEL_GIT_COMMIT_SHA;
 try{return execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}catch{return 'local'}
}
// Baked into both the browser bundle and version endpoint for this deployment.
const appVersion=createHash('sha256').update(revision()+'|'+(process.env.VERCEL_DEPLOYMENT_ID||process.env.VERCEL_URL||'local')).digest('hex').slice(0,20);
const config:NextConfig={
 devIndicators:false,
 serverExternalPackages:['pdfkit'],
 outputFileTracingIncludes:{
  '/api/staff/hr/payslips':['./src/server/documents/fonts/NotoSansDevanagari.ttf'],
  '/api/staff/admissions/offers':['./src/server/documents/fonts/NotoSansDevanagari.ttf'],
 },
 env:{NEXT_PUBLIC_APP_VERSION:appVersion},
 async headers() {
  return ['/fonts/:path*', '/landing-pages/aura-2026-10-27-assets/:path*'].map(source => ({
   source, headers: [{key:'Access-Control-Allow-Origin',value:'*'}],
  }));
 },
 // Let browser checks run without sharing the active developer server's cache.
 // ACADEMYOS_DIST_DIR gives each parallel QA build its own output folder (relative, e.g. .next/qa-admin).
 distDir:process.env.ACADEMYOS_DIST_DIR&&/^\.next\/[\w-]+$/.test(process.env.ACADEMYOS_DIST_DIR)?process.env.ACADEMYOS_DIST_DIR:
  process.env.ACADEMYOS_SIGNUP_REVIEW==='1'?'.next/signup-review':
  process.env.ACADEMYOS_ISOLATED_PREVIEW==='1'?'.next-preview':'.next',
};
export default config;
