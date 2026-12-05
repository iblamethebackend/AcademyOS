'use client';

import {useSyncExternalStore,type ReactNode} from 'react';
import {DirectorDayView, type DirectorDaySection} from '@/features/director/components/director-today';
import {directorGroups} from '@/features/director/components/navigation';
import {WorkspaceNavigationShell, type NavigationGroup} from '@/shared/ui/workspace-navigation-shell';
import {useTheme} from '@/shared/ui/theme-toggle';
import {previewDirectorDay, readPreviewAbsences} from './director-preview-data';
import '@/app/director/director.css';

const previewPrefix = '#director-preview-';
const previewSections:ReadonlySet<string> = new Set<DirectorDaySection>(['today','classes-today','attendance-by-campus','teacher-activity']);
const relatedPreviews:Record<string,string> = {
  'marks-windows':'exams',
  'assigned-work':'academic-head',
  'family-notices':'communications',
  'admissions-pipeline':'admissions',
  'fee-collection':'finance',
  'sports':'sports',
  'facilities':'facilities',
  'transport-incidents':'transport',
  'medical-room':'medical',
  'counselling-trends':'counseling',
};

function sectionHref(page:string, query?:URLSearchParams) {
  if (relatedPreviews[page]) return '/platform/preview/'+relatedPreviews[page];
  return previewPrefix+page+(query?.size?'?'+query:'');
}

const groups:NavigationGroup[] = directorGroups.flatMap(group=>{
  const items = group.items.filter(item=>previewSections.has(item.id)||relatedPreviews[item.id])
    .map(item=>({id:item.id,label:item.label,icon:item.icon,href:sectionHref(item.id)}));
  return items.length?[{label:'label' in group?group.label:undefined,items}]:[];
});

function subscribeToLocation(update:()=>void) {
  window.addEventListener('hashchange',update);
  return ()=>window.removeEventListener('hashchange',update);
}

export function ProductPreview({previewActions}:{previewActions?:ReactNode}) {
  const {theme} = useTheme();
  const hash = useSyncExternalStore(subscribeToLocation,()=>window.location.hash,()=>'');
  const [sectionName,search] = hash.startsWith(previewPrefix)?hash.slice(previewPrefix.length).split('?'):[];
  const section = previewSections.has(sectionName)?sectionName as DirectorDaySection:'today';
  const query = new URLSearchParams(search);

  return <WorkspaceNavigationShell label="Director workspace preview" school="Greenfield School" year="2026–27 · Term 2"
    groups={groups} avatar="RS" theme={theme} embeddedHref={sectionHref(section)} closeHref={previewActions?'/platform/try-now#workspace':undefined} account={
      <div className="modal-body director-account"><strong>Riya Shah</strong><p>Sample Director account · Greenfield School</p>{previewActions}</div>
    }>
    <div className="director-page">
      <DirectorDayView key={hash} day={previewDirectorDay} section={section} campus={query.get('campus')??undefined}
        teacher={query.get('teacher')??undefined} initialFilter={query.get('view')??undefined}
        previewHref={sectionHref} readAbsences={readPreviewAbsences}/>
    </div>
  </WorkspaceNavigationShell>;
}
