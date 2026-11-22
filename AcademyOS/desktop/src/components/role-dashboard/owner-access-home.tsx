'use client';

import {createContext,useContext} from 'react';
import {useRouter} from 'next/navigation';
import {setupSteps} from '@/lib/model';
import {workspaceHref} from '@/lib/workspace';
import {useSetup} from '../setup-context';
import {findDashboard} from './model';
import {RoleDashboard,type OwnerDashboardControls} from './role-dashboard';

type HomeShell = Pick<OwnerDashboardControls,'openSearch'|'openProfile'|'openWorkspaces'|'openActivity'|'activityButton'|'activityOpen'> & {
  name:string; emailConfirmed:boolean|null; openVerification:()=>void; openHelp:()=>void;
};
export const OwnerHomeContext = createContext<HomeShell|null>(null);
const access = findDashboard('access')!;

export function OwnerAccessHome() {
  const router=useRouter();
  const {state,cloud}=useSetup();
  const shell=useContext(OwnerHomeContext);
  if(!shell)throw new Error('Missing owner workspace shell');
  const next=setupSteps.find(step=>!state.completed.includes(step.id));
  const continueHref=workspaceHref(next?.id||'launch');
  const progress=setupSteps.filter(step=>state.completed.includes(step.id)).length+Number(state.activated);
  const emailState=shell.emailConfirmed===null?'Local preview':shell.emailConfirmed?'Verified':'Pending';
  const links:Record<string,string>={
    'Register school':'/register-school','Start school registration':'/register-school',
    'Join a school':'/signup/join','Enter invitation details':'/invite/accept','Accept invitation':'/invite/accept',
    'Account recovery':'/reset-password','Recovery options':'/reset-password',
    'Invitations':'/workspace/people','Review invitation scope':'/workspace/people',
    'Verify school contact':'/workspace/school','Finish minimum setup':continueHref,
    'Security':'/workspace/settings',
  };
  const controls:OwnerDashboardControls={
    ...shell, schoolName:state.school.name,academicYear:state.academic.name,continueHref,
    emailStatus:{label:shell.emailConfirmed?'Email verified':emailState==='Pending'?'Email pending':'Local preview',
      description:cloud?'Verification applies to the signed-in owner.':'Email verification requires a connected account.',verified:shell.emailConfirmed===true},
    openAction(label){
      if(label==='Verify email'||label==='Review verification')shell.openVerification();
      else if(label==='Help & support')shell.openHelp();
      else if(links[label])router.push(links[label]);
    },
  };
  return <RoleDashboard owner={controls} screen={{...access,account:shell.name,
    stats:[
      ['Setup progress',progress+' of '+(setupSteps.length+1),state.activated?'Workspace activated':'Provisional school · not yet activated'],
      ['Email verification',emailState,'Initial owner identity only'],
      ['School verification','Pending','Contact review required'],
    ],
    foot:(cloud?'School workspace':'Local workspace')+' · '+state.school.name,
    scope:[state.campuses[0]?.name,state.academic.name].filter(Boolean).join(' · '),
  }}/>;
}
