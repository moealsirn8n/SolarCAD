import {useState} from 'react';
import {active,type Account} from '../session';
import {Icon} from '../workspace/Appearance';
import type {Index} from './Projects';
import type {PortfolioRow} from './Portfolio';

export type ChartFilter={type:'month'|'status';key:string;label:string};
const groups=[
  ['draft','In design','var(--ui-bar)'],
  ['primary','Design selected','#609ee2'],
  ['none','No drawing','#edb651']
] as const;
function monthKey(row:PortfolioRow){
  const date=row.p.created&&new Date(row.p.created);
  return date&&Number.isFinite(date.getTime())?date.toISOString().slice(0,7):'';
}
export function designStage(row:PortfolioRow){
  return row.d?.primaryFor?'primary':row.d?'draft':'none';
}
export function chartIncludes(row:PortfolioRow,filter?:ChartFilter){
  return !filter||(filter.type==='month'?monthKey(row):designStage(row))===filter.key;
}
export function StageDot({row}:{row:PortfolioRow}){
  const [,label,color]=groups.find(([key])=>key===designStage(row))!;
  return <span className="stage-dot"><i style={{background:color}}/>{label}</span>;
}

type Props={
  index:Index;user:Account;rows:PortfolioRow[];create?:()=>void;
  filter?:ChartFilter;apply:(next?:ChartFilter)=>void;
};
export function PortfolioOverview({index,user,rows,filter,apply,create}:Props){
  const [unit,showCount]=useState<boolean>();
  const pinned=rows.filter(r=>r.d?.primaryFor);
  const count=unit??(!pinned.length&&rows.length>0);
  const capacity=(list:PortfolioRow[])=>list.reduce((total,row)=>total+(row.d?.primaryFor?row.dc??0:0),0);
  const format=(n:number)=>n.toLocaleString(undefined,{minimumFractionDigits:1,maximumFractionDigits:3});
  const running=rows.filter(r=>r.status==='ACTIVE').length;
  const recent=rows.find(r=>r.d)?.d;
  const metrics=[
    ['folder','Projects',rows.length,'/projects'],
    ['pin','Locations',index.sites.length,'/locations'],
    ['plan','Drawings',index.designs.filter(d=>!d.archived).length,'/drawings'],
    ['bolt','DC capacity',pinned.length?format(capacity(pinned)):'—','/projects']
  ] as const;

  // Use project creation dates in UTC. Only the designated drawing contributes capacity.
  const now=new Date();
  const months=Array.from({length:6},(_,i)=>{
    const date=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-5+i,1));
    const key=date.toISOString().slice(0,7);
    const label=date.toLocaleDateString('en',{month:'short',year:'numeric',timeZone:'UTC'});
    const matches=rows.filter(row=>monthKey(row)===key);
    const value=count?matches.length:capacity(matches);
    const display=count?String(value):matches.some(r=>r.d?.primaryFor)?format(value):'—';
    return {key,label,value,display};
  });
  const max=Math.max(...months.map(m=>m.value),.001);
  let angle=0;
  const statuses=groups.map(([key,label,color])=>{
    const n=rows.filter(r=>designStage(r)===key).length;
    const start=angle;
    angle+=360*n/(rows.length||1);
    return {key,label,color,n,segment:color+' '+start+'deg '+angle+'deg'};
  });
  const toggle=(f:ChartFilter)=>apply(f.key===filter?.key?undefined:f);
  return <div className="portfolio-home">
    <div className="home-title">
      <div><p>{active(user).name} &nbsp; / &nbsp; Workspace</p><h1 aria-label="Dashboard · Portfolio overview">Portfolio overview</h1></div>
      <div className="home-links">
        {create&&<button onClick={create} className={recent?'':'home-cta'}>+ New project</button>}
        {recent&&<a className="home-cta" href={'/designs/'+recent.id+'/layout'}><Icon name="plan"/>Open {recent.name} in Designer</a>}
      </div>
    </div>
    <div className="home-metrics">
      {metrics.map(([icon,name,value,url])=><a key={name} href={url} aria-label={name}>
        <Icon name={icon} size={21}/><div><small>{name}</small><strong>{value}{icon==='bolt'&&<small> kWp</small>}</strong></div>
      </a>)}
    </div>
    <div className="home-plots">
      <section aria-label="Monthly project chart">
        <div className="plot-title"><div><h2>{count?'Project count':'Project capacity'}</h2>
          <small>By creation month · {count?'Projects':'Selected designs in kWp'}</small></div>
          <div className="plot-unit">{['kWp','Projects'].map((name,i)=><button type="button" key={name}
            aria-pressed={count===!!i} onClick={()=>showCount(!!i)}>{name}</button>)}</div>
        </div>
        <div className="home-bars">{months.map(({key,label,value,display})=>{
          const detail=label+' · '+(display==='—'?'No designated design':display+(count?(value===1?' project':' projects'):' kWp'));
          return <button key={key} title={detail} aria-label={detail} aria-pressed={filter?.key===key}
            onClick={()=>toggle({type:'month',key,label})}><b>{display}</b>
            <i style={{height:value/max*65+'%'}}/><span>{label.split(' ')[0]}</span></button>;
        })}</div>
      </section>
      <section aria-label="Project design status">
        <h2>Design status</h2><small>Choose a status to filter the project list</small>
        <div className="home-donut">
          <button className="plot-ring" type="button" title="Show all projects" aria-label="Clear chart filter" onClick={()=>apply()}
            style={{background:rows.length?'conic-gradient('+statuses.map(s=>s.segment).join(',')+')':'var(--ui-line)'}}>
            <span><b>{rows.length}</b>Projects</span>
          </button>
          <div>{statuses.map(({key,label,color,n})=><button key={key} aria-pressed={filter?.key===key}
            onClick={()=>toggle({type:'status',key,label})}><i style={{background:color}}/>{label}<b>{n}</b></button>)}</div>
        </div>
      </section>
    </div>
    <div className="home-caption"><a href="/projects?status=ACTIVE">{running} active projects</a>
      <span>Project design selected for {pinned.length} of {rows.length} {rows.length===1?'project':'projects'}</span>
      <a href="/team">Team</a><a href="/billing">Billing</a></div>
  </div>;
}
