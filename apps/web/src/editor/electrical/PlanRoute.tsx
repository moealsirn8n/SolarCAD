import {lazy,Suspense,useMemo} from 'react';
import type {Drawing} from '../model';
import {TrayEditor} from './TrayEditor';
import {trayFor,trayKey} from './trays';
import {laneStart} from './traySections';
import {CableSection} from './CableSection';
import {cardLead} from './inverterCard';
import {longestSection,routeFor} from './cablePaths';
import {lead,poles,type Pole} from './wiring';
import type {Wiring} from './useWiring';

const PassageControls=lazy(()=>import('../studies/PassageControls'));
const PlanLengths=lazy(()=>import('../studies/RouteLengths'));

type Route={key:string;name:string;pole:Pole;path:ReturnType<typeof lead>;from?:string;to?:string};

function routes(d:Drawing,compact:boolean,current:string,links:boolean){
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const result:Route[]=[];
  for(const s of d.strings){
    for(const pole of poles){
      const path=(compact?cardLead:lead)(d,s,pole);
      if(path.length>1)result.push({key:s.id+'/'+pole,name:s.name+(pole==='positive'?' · Positive +':' · Negative −'),pole,path});
    }
    if(!links&&s.id!==current)continue;
    for(let i=1;i<s.panels.length;i++){
      const a=panels.get(s.panels[i-1]),b=panels.get(s.panels[i]);
      if(!a||!b)continue;
      const path=routeFor(s,a,b,i-1);
      if(path.length>1)result.push({key:s.id+'/'+a.id,name:s.name+' · Link '+i,pole:'positive',path,from:a.id,to:b.id});
    }
  }
  return result;
}

export function PlanRoute({drawing:d,wire:w,compact=false}:{drawing:Drawing;wire:Wiring;compact?:boolean}){
  const s=w.current;
  const part=w.cablePart;
  const all=useMemo(()=>s?routes(d,compact,s.id,!!w.link):[],[d,compact,s,w.link]);
  if(!s)return <Suspense fallback={null}><PassageControls spacing={w.spacing.cm} d={d} active={w.passage} select={w.editPassage}
    change={w.commit}/></Suspense>;
  const options=all.filter(r=>r.key.startsWith(s.id+'/'));
  const pick=w.section?.id===s.id?w.section:undefined;
  const pole=part==='positive'||part==='negative'?part:part==='all'&&!pick?.from?pick?.pole:undefined;
  const route=options.find(r=>w.link?r.from===w.link:!r.from&&r.pole===pole);
  const index=route&&pick&&pick.from===route.from&&pick.pole===route.pole?
    Math.min(pick.index,route.path.length-2):route?longestSection(route.path):0;
  function choose(r?:Route){
    w.pickLink(r?.from??'');
    w.selectPart(!r?'all':r.from?'jumpers':r.pole);
    if(!r){w.selectSection(undefined);return;}
    const t=trayFor(d,{stringId:s!.id,pole:r.pole,from:r.from});
    const start=t?laneStart(t,t.members.findIndex(m=>trayKey(m)===r.key),r.path):-1;
    w.selectSection({id:s!.id,from:r.from,pole:r.pole,index:start<0?longestSection(r.path):start,pinned:true});
  }
  return <>
    {options.length>0&&<label className="route-select">DC cable
      <select aria-label="DC cable" value={route?.key??''} onChange={e=>choose(options.find(r=>r.key===e.target.value))}>
        <option value="">Pick any cable on plan</option>
        {options.map(r=><option key={r.key} value={r.key}>{r.name}</option>)}
      </select>
    </label>}
    <Suspense fallback={null}><PassageControls spacing={w.spacing.cm} d={d} active={w.passage} select={w.editPassage}
      change={w.commit} current={{id:s.id,pole:route?.pole,from:route?.from}}/></Suspense>
    {route&&<Suspense fallback={null}><PlanLengths d={d} id={s.id} pole={route.pole} from={route.from}/></Suspense>}
    {route&&!w.passage.startsWith('earth/')&&<TrayEditor d={d} run={{stringId:s.id,pole:route.pole,from:route.from,to:route.to}} path={route.path} index={index} change={w.commit}
      pick={i=>w.selectSection({id:s.id,pole:route.pole,from:route.from,index:i,pinned:true})}/>}
    {route&&!w.passage.startsWith('earth/')&&!trayFor(d,{stringId:s.id,pole:route.pole,from:route.from})&&<CableSection limit={route.from?32:64} key={route.key} path={route.path} index={index} spacing={w.spacing.cm}
      neighbors={all.filter(r=>r!==route&&(!!route.from||!r.from))}
      select={index=>w.selectSection({id:s.id,pole:route.pole,from:route.from,index,pinned:pick?.pinned})}
      apply={points=>route.from&&route.to?w.jumperRoute(s,route.from,route.to,points):w.route(route.pole,points,s)}/>}
  </>;
}
