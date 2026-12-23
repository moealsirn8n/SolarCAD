import {buildScene,shade,solarPosition,type Location} from '../../../../api/src/drawings/solar';
import type {Drawing} from '../model';
import type {Finding,Sizing} from '../sizing';

export type SunSample={date:string;time:number;site:Location};
export function exposure(d:Drawing,sample:SunSample){
  const {site,date,time}=sample;
  if(!date||!site.timezone||!Number.isFinite(site.latitude)||!Number.isFinite(site.longitude))return;
  let position;
  try{position=solarPosition(site,date,time,d.roof.north??0);}catch{return;}
  if(!position.valid||position.elevation<=0)return;
  const scene=buildScene(d),fractions=shade(scene,position.direction);
  return new Map(scene.panels.map((p,i)=>[p.id,fractions[i]]));
}
export function shadeChecks(base:Sizing,fractions?:Map<string,number>):Finding[]{
  if(!fractions)return [];
  const checks:Finding[]=[];
  for(const v of base.inverters)for(const t of v.inputs){
    const values=t.group.map(row=>row.s.panels.reduce((sum,id)=>sum+(fractions.get(id)??0),0)/row.n);
    const spread=Math.max(...values)-Math.min(...values);
    if(spread>1e-8)checks.push({level:'Review',strings:t.group.map(r=>r.s.id),stringId:t.group[0].s.id,
      text:v.name+' / MPPT '+t.mppt+' · '+t.group.map(r=>r.s.name).join(', ')+' · Average shaded area differs by '+(spread*100).toFixed(1)+' percentage points at the selected 3D time.',
      fix:'Compare shade sources at several times and consider independent trackers. This geometric sample does not predict annual loss.'});
  }
  return checks;
}
