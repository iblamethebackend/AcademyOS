'use client';
import Link from 'next/link';
import {useSetup} from './setup-context';
import {DashIcon as Icon} from './dashboard-icons';
import {schoolTasks,staffActivity} from '@/lib/staff-tasks';
import './workspace-staff-activity.css';

export function StaffActivityOverview(){
 const {state}=useSetup(),tasks=schoolTasks(state),members=state.members.filter(m=>m.status==='Active');
 const active=members.filter(m=>staffActivity(tasks,m.id).active).length;
 const submitted=tasks.filter(t=>t.status==='Submitted').length;
 return <section className="ws-panel staff-overview" aria-labelledby="staff-overview-title"><div className="ws-section-heading"><div><h2 id="staff-overview-title">Your team, making progress.</h2><p>Staff tasks and recorded submissions, in one place.</p></div><Link className="text-button" href="/workspace/staff-activity">View staff activity<Icon name="arrow" size={15}/></Link></div><div className="staff-overview-counts"><span><strong>{active}</strong> with submissions in 7 days</span><span><strong>{tasks.filter(t=>t.status!=='Completed').length}</strong> open tasks</span><span><strong>{submitted}</strong> awaiting review</span><span><strong>{tasks.filter(t=>t.status==='Completed').length}</strong> completed</span></div><p className="staff-context">{tasks.length?'Based on submissions recorded by the school owner.':'No tasks or submissions recorded yet. Assign the first task to start tracking your team.'}</p></section>;
}
