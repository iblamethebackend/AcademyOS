import {BookOpen,CircleCheck,FileText,GitCompare,LayoutGrid,MessageCircle} from 'lucide-react';
import {resources} from '../landing/marketing-catalog';

const destinations = [
  ['how-it-works',LayoutGrid],
  ['blog',BookOpen],
  ['compare',GitCompare],
  ['tools/readiness-check',CircleCheck],
  ['platform/school-report',FileText],
  ['faq',MessageCircle],
] as const;

export const guideResources = destinations.map(([path,icon])=>({
  path,icon,href:'/'+path,label:resources.find(page=>page.path===path)!.label,
}));

export function guideResourceFor(path:string) {
  return guideResources.find(resource=>path===resource.path || path.startsWith(resource.path+'/'));
}
