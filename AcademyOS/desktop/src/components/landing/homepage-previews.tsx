import {motion} from 'motion/react';
import {BrandMark, BrandWordmark} from '../brand';
import {DashIcon as Icon} from '../dashboard-icons';
import {roles} from './homepage-content';
import {usePublicSettings} from './marketing-shell';

const attendance = [37,51,44,64,58,84,76,93,82,96];
const fees = [26,42,50,72,51,69,100,79,100];
const admin = {
 label:'Admin dashboard',
 title:'Your school, at a glance.',
 greeting:'Monday, 17 November · North campus',
 nav:['Overview','Academics','Students','Attendance','Finance','Staff & HR','Reports','Calendar'],
 metrics:[['Total students','1,248'],['Attendance today','96.8%'],['Fees collected','₹24.8L']],
 chart:'Attendance overview',
 bars:attendance,
 list:'School calendar',
 items:[['09:00','School assembly'],['10:30','Assessment planning'],['13:00','Parent-teacher meeting']],
 note:'Term 02 assessment schedule published',
};
const navIcons = ['grid','book','people','check','coins','card','chart','calendar'];

export function Bars({values,accent=values.length-2,animate=false}:{values:readonly number[];accent?:number;animate?:boolean}){
 const {paused}=usePublicSettings();
 return <div className="ah-bars" aria-hidden="true">
  {values.map((value,index)=><motion.i
   key={index}
   data-accent={index===accent}
   style={{height:value+'%'}}
   initial={animate&&!paused?{scaleY:.2}:false}
   whileInView={animate&&!paused?{scaleY:1}:undefined}
   viewport={{once:true}}
   transition={{duration:.52,delay:index*.035,ease:[.22,1,.36,1]}}
  />)}
 </div>;
}

export function Snapshot({index}:{index:number}){
 switch(index){
  case 0:
   return <div className="ah-mini" aria-label="Sample admissions pipeline">
    <small>Admissions pipeline</small>
    {['Applied','In review','Enrolled'].map((label,i)=><div className="ah-pipeline" key={label}><span>{label}</span><i style={{width:[88,74,57][i]+'%'}}/></div>)}
   </div>;
  case 1:
   return <div className="ah-mini"><small>Grade 08 / timetable</small><div className="ah-mini-timetable">
    {[['09:00','Maths'],['10:30','Science'],['12:00','English']].map(([time,subject])=><div key={time}><span>{time}</span><b>{subject}</b></div>)}
   </div></div>;
  case 2:
   return <div className="ah-mini ah-mini-chart"><div><small>Fee collection</small><strong>₹24.8L</strong><span>November · Sample data</span></div><Bars values={fees}/></div>;
  case 3:
   return <div className="ah-mini ah-mini-chart"><div><small>Team attendance</small><strong>84 / 88</strong><span>Present today</span></div><div className="ah-team-bars" aria-hidden="true"><i/><i/><i/><i/></div></div>;
  case 4:
   return <div className="ah-mini"><small>Parent–teacher meeting</small><div className="ah-mini-meeting"><span>NOV <b>18</b></span><div><b>Term progress review</b><br/>10:30 AM · Grade 08</div></div></div>;
  default:
   return <div className="ah-mini"><small>Your assignments</small>{['Algebra worksheet','Science project','English reading'].map((task,i)=><div className="ah-mini-task" key={task}><span>{task}</span><span>{['Today','Thu','Fri'][i]}</span></div>)}</div>;
 }
}

export function MiniRows({title,rows}:{title:string;rows:readonly (readonly [string,string])[]}){
 return <div className="ah-mini-rows"><strong>{title}</strong><dl>
  {rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
 </dl></div>;
}

export function Dashboard({role}:{role?:typeof roles[number]}){
 const view=role??admin;
 return <div className="ah-dashboard" data-workspace={role?.id??'admin'} aria-label={view.label+' preview'}>
  <aside className="ah-dashboard-sidebar" aria-hidden="true">
   <div className="ah-dashboard-brand"><BrandMark/><BrandWordmark/></div>
   <span>Workspace</span>
   <ul>{view.nav.map((label,index)=><li key={label} data-selected={index===0}><Icon name={navIcons[index]} size={13}/>{label}</li>)}</ul>
   <div className="ah-dashboard-location">North campus <Icon name="down" size={10}/></div>
   <small>Settings · Help</small>
  </aside>
  <div className="ah-dashboard-body">
   <div className="ah-dashboard-top"><span>{view.label}</span><small>2025–26 / Term 02 <Icon name="search" size={12}/> <Icon name="bell" size={12}/></small></div>
   <div className="ah-dashboard-content">
    <header><div><span className="ah-dashboard-mobile-brand"><BrandMark/><BrandWordmark/></span><h3>{view.title}</h3><p>{view.greeting}</p></div><span className="ah-sample-label">Sample data</span></header>
    <dl className="ah-dashboard-metrics">
     {view.metrics.map(([label,value],index)=><div key={label} data-attendance={!role&&index===1}><dt>{label}</dt><dd>{value}</dd>{!role&&<small>{['Current academic year','Updated today','This month'][index]}</small>}</div>)}
    </dl>
    <div className="ah-dashboard-panels">
     <section className="ah-dashboard-chart">
      <h4>{view.chart}<small>This term</small></h4><Bars values={view.bars} animate/>
      <div className="ah-dashboard-days" aria-hidden="true"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span></div>
     </section>
     <section className="ah-dashboard-list"><h4>{view.list}</h4><ul>{view.items.map(([value,label])=><li key={label}><span>{value}</span>{label}</li>)}</ul></section>
     <section className="ah-dashboard-notice"><h4>Recent notifications</h4><p>{view.note}</p>{!role&&<p>New admission documents ready for review</p>}</section>
     {!role&&<section className="ah-dashboard-staff"><h4>Staff attendance</h4><strong>84 / 88</strong></section>}
    </div>
   </div>
  </div>
 </div>;
}
