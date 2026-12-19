import {buildScene} from '../../../../api/src/drawings/solar';
import {earthLinks} from '../../../../api/src/drawings/passages';
import type {Drawing} from '../model';
import {nearestRun,type Candidate} from '../electrical/trays';
import {earthRuns,siteRuns} from './siteWiring';
import {defaults,sizeOpening} from './cableFit';

// The symbol's stacked ports do not represent the path across the roof.
export function roofLeads(d:Drawing,options:Candidate[]){
  if(!d.inverters.some(v=>v.wallMount))return options;
  const paths=new Map(siteRuns(d,buildScene(d)).filter(r=>r.syntheticEntry&&!r.link&&d.inverters.some(v=>v.wallMount&&d.strings.some(s=>s.id===r.id&&s.inverter===v.id))).map(r=>[r.id+'/'+r.pole,r.path.slice(0,-1)]));
  return options.map(c=>{
    const path=!c.from&&paths.get(c.stringId+'/'+c.pole);
    return path?{...c,path}:c;
  });
}

export function incomingEarth(d:Drawing,feed:string,point:{x:number;y:number}){
  const previous=d.cableFit?.routes?.find(r=>r.feed===feed);
  if(!previous?.points?.length)return;
  const route=earthRuns(d,buildScene(d)).find(r=>r.feed===feed);
  if(!route)return;
  const {index}=nearestRun(route.path,point);
  return previous.points.slice(0,index);
}

export function InverterSleeve({d,leads,earth,radius,set}:{d:Drawing;leads:Candidate[];earth:boolean;radius:number;set:(r:number)=>void}){
  const owners=leads.map(c=>c.stringId+'/'+c.pole);
  if(earth)owners.push('feed/'+(earthLinks(d).at(-1)?.feed??'earth/pending'));
  const fit=sizeOpening(d,owners,2*radius,2000);
  const inner=2*(radius-(d.cableFit??defaults).wall);
  return <>
    <label><input type="checkbox" checked={radius!==0} onChange={e=>set(e.target.checked?25:0)}/>Round sleeve to inverter</label>
    {radius!==0&&<>
      <small>End the tray under the last panel. The sleeve continues to the wall and down to the inverter, replacing downstream bends.</small>
      <div className="tray-actions">{[25,32].map(r=><button type="button" key={r} aria-pressed={radius===r} onClick={()=>set(r)}>R {r} mm</button>)}</div>
      <label>Outside radius (mm)<input type="number" required min={5} max={200} step="any" value={Number.isNaN(radius)?'':radius} onChange={e=>set(e.target.value===''?NaN:+e.target.value)}/></label>
      {Number.isFinite(radius)?<small>Ø {radius*2} mm outside · Ø {+inner.toFixed(2)} mm inside · {fit.n} cables · {fit.percent.toFixed(1)}% fill · Estimated minimum Ø {fit.outer} mm</small>:<small>Enter a radius from 5 to 200 mm.</small>}
      {fit.warning&&<small role="alert">{fit.warning}</small>}
    </>}
  </>;
}
