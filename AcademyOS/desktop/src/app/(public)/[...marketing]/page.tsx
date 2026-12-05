import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {marketingPages} from '@/features/site/components/landing/marketing-catalog';
import {MarketingDetail} from '@/features/site/components/landing/marketing-detail';
import {WorkspaceDemoPage} from '@/features/site/components/landing/workspace-demo-page';

type PageProps={params:Promise<{marketing:string[]}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export const dynamicParams=false;
export function generateStaticParams(){return [...marketingPages.map(p=>p.path),'platform/try-now'].map(path=>({marketing:path.split('/')}))}
export async function generateMetadata({params}:PageProps):Promise<Metadata>{
 const path=(await params).marketing.join('/');
 if(path==='platform/try-now')return {title:'Try the school workspace · AcademyOS',description:'Explore a school workspace with interactive sample records.'};
 const page=marketingPages.find(p=>p.path===path);
 return page?{title:page.label+' · AcademyOS',description:page.summary}:{};
}
function count(value:unknown,max:number){return typeof value==='string'&&/^\d{1,3}$/.test(value)&&+value>=1&&+value<=max?String(+value):undefined}
export default async function Page({params,searchParams}:PageProps){
 const path=(await params).marketing.join('/');
 if(path==='platform/try-now')return <WorkspaceDemoPage/>;
 const page=marketingPages.find(p=>p.path===path);
 if(!page)notFound();
 const query=path==='platform/school-report'||path==='tools/readiness-check'?await searchParams:{};
 return <MarketingDetail key={path} page={page} focus={typeof query.focus==='string'?query.focus:undefined} scope={{campuses:count(query.campuses,20),staff:count(query.staff,500),rollout:typeof query.rollout==='string'&&['campus-pilot','school-rollout','multi-campus'].includes(query.rollout)?query.rollout:undefined}}/>;
}
