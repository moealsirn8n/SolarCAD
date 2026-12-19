import {requiredLength} from './cableSchedule';
import {useMemo} from 'react';
import {buildScene} from '../../../../api/src/drawings/solar';
import type {Drawing} from '../model';
import type {Pole} from '../electrical/wiring';
import {routeLength,siteRuns,type Run} from './siteWiring';

type Props={slack?:number;runs:Run[];run:Run;index?:number};
const metres=(n:number)=>n.toFixed(3)+' m';

export function RouteLengths({runs,run,index,slack=0}:Props){
  const string=runs.filter(r=>r.id===run.id);
  const leads=string.filter(r=>!r.link);
  const sum=(list:Run[])=>list.reduce((total,r)=>total+routeLength(r.points),0);
  const section=index!==undefined&&run.sections[index+1]?
    routeLength(run.legs?.[index]??[run.sections[index],run.sections[index+1]]):undefined;
  return <section className="route-lengths" aria-label="Cable lengths" aria-live="polite">
    <div>3D cable length<strong>{metres(routeLength(run.points))}</strong></div>
    <div>Required (+{slack}%)<b aria-label="Required cable length">{metres(requiredLength(routeLength(run.points),slack))}</b></div>
    {section!==undefined&&<div>Selected section<b>{metres(section)}</b></div>}
    {leads.length===2&&<div>Both leads (+ / −)<b>{metres(sum(leads))}</b></div>}
    {string.length>leads.length&&<div>{leads.length?'String incl. links':'Links total'}<b>{metres(sum(string))}</b></div>}
    <small>Actual lengths include drops. Slack applies to the full cable.</small>
  </section>;
}

// Lazy-loaded by the plan so normal 2D editing does not load the 3D renderer.
export default function PlanLengths({d,id,pole,from}:{d:Drawing;id:string;pole:Pole;from?:string}){
  const runs=useMemo(()=>siteRuns(d,buildScene(d),id),[d,id]);
  const run=runs.find(r=>r.pole===pole&&r.link?.from===from);
  return run?<RouteLengths slack={d.installationSlack?.dc} run={run} runs={runs}/>:null;
}
