import {profile} from '../../../../api/src/drawings/weather-profile';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {connectedPreview,type Inputs} from '../../../../api/src/drawings/yield';
import type {Proposal} from '../../../../api/src/drawings/layout-types';
import {placement} from '../../../../api/src/drawings/layout/placement';
import {buildScene} from '../../../../api/src/drawings/solar';
import {propose} from '../electrical/proposal';
import {routeLength,siteRuns} from '../studies/siteWiring';
import {uid,type Drawing} from '../model';

export type Fit={error?:string;connectedCount?:number;connectedDc?:number;total?:number;metres?:number;issues?:string[];energy?:number};
export async function wiringFit(d:Drawing,p:Proposal,weather?:Inputs):Promise<Fit>{
  // The slot itself contains the oriented dimensions of the pinned alternative.
  const other=p.slots.find(s=>s.secondary);
  const alt=other&&p.variant?{variant:p.variant,widthMm:10*(other.landscape?other.h:other.w),heightMm:10*(other.landscape?other.w:other.h)}:undefined;
  const added=placement(d,p,alt,uid);
  const preview:Drawing={...d,panels:[...d.panels,...added.panels],structures:[...d.structures??[],...added.structures]};
  const shade=new Map<string,number>();
  if(p.review){
    d.panels.forEach((panel,i)=>shade.set(panel.id,p.review!.existing[i]/100));
    p.slots.forEach((slot,i)=>shade.set(added.panels[added.order.get(slot)!].id,p.review!.added[i]/100));
  }
  const plan=propose(preview,[],500,{shade});
  if(plan.error)return {error:plan.error};
  const {connectedCount,connectedDc}=plan.review.capacity;
  const ids=new Set(plan.next.strings.filter(s=>s.inverter&&s.panels.length).map(s=>s.id));
  const leads=siteRuns(plan.next,buildScene(plan.next),'',undefined,ids);
  const metres=leads.length===ids.size*2&&ids.size?leads.reduce((sum,r)=>sum+routeLength(r.points),0):undefined;
  const issues=plan.notes.slice();
  let energy:number|undefined;
  const problem=electricalReport(plan.next,plan.review).findings.find(f=>f.level==='Limit');
  if(problem)issues.unshift('Resolve the limit before comparing connected energy. '+problem.text);
  else if(weather){
    try{
      const inputs=profile.parse({...weather,flow:undefined});
      const ac=await connectedPreview(plan.next,inputs);
      if(!Number.isFinite(ac)||ac<0)throw Error();
      energy=ac;
    }
    catch{issues.unshift('Check the weather and electrical inputs before estimating connected energy.');}
  }
  return {connectedCount,connectedDc,total:preview.panels.length,metres,issues,energy};
}

export function preferred(fit:Fit[]){
  if(fit.length!==2||fit.some(t=>t.energy===undefined||!t.connectedCount))return;
  const [a,b]=fit;
  const difference=Math.round(a.energy!)-Math.round(b.energy!);
  if(difference)return difference>0?0:1;
  if(a.metres!=null&&b.metres!=null&&Math.abs(a.metres-b.metres)>=.1)return a.metres<b.metres?0:1;
}
