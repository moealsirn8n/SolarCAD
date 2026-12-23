import type {Model} from '../../../../api/src/catalog';
import {keyOf,pinOf} from '../../../../api/src/projects/catalog-links';
import {networkError} from '../../../../api/src/drawings/topology';
import {electricalReport} from '../../../../api/src/drawings/engineering';
import {capacity} from '../../../../api/src/drawings/capacity';
import {optimizerProfile} from '../sizing';
import type {Drawing} from '../model';
import {replacePrimary} from './replacement';
import {propose} from './proposal';
import type {PlanOptions} from './allocation';

type Search={selected?:string[];cap?:number;options?:PlanOptions};
export type Candidate={
  key:string;label:string;count:number;ac:number;trackers:number;ports:number;connected:number;kw:number;
  reasons:string[];unknown:string[];notes:string[];current:boolean;complete:boolean
};

export function evaluateInverter(d:Drawing,m:Model,{selected=[],cap=500,options}:Search={}):Candidate{
  const spec=m.data;
  if(spec.kind!=='inverter')throw Error('Choose an inverter.');
  const installed=capacity(d).installedDc;
  const count=d.inverters.length||Math.max(1,Math.ceil(installed/Math.min(spec.maxKw,(spec.maxRatio??Infinity)*spec.acKw)-1e-9));
  const key=keyOf(m);
  const result:Candidate={key,label:pinOf(m).label+' R'+m.version,count,ac:spec.acKw,trackers:spec.trackers,
    ports:spec.mpptInputs?.reduce((n,v)=>n+v,0)??0,connected:0,kw:0,reasons:[],unknown:[],notes:[],complete:false,
    current:!!d.equipment?.inverter&&keyOf(d.equipment.inverter)===key};
  const reject=(reason:string)=>({...result,reasons:[reason]});
  if(m.retired||m.platformRetired)return reject('Retired revision.');
  if(!spec.mpptInputs)return reject('Confirm the physical inputs for this revision first.');
  if(!d.panels.length)return reject('Place modules before comparing inverters.');
  if(count>50)return reject('The PV power alone requires more than 50 inverters.');
  if(optimizerProfile(d).active||spec.pvDesign==='Optimizer'||spec.pvDesign==null&&/solar\s*edge/i.test(spec.manufacturer))
    return reject('Vendor verification required for an optimizer system.');
  if(d.equipment?.gridMode&&spec.gridMode&&spec.gridMode!==d.equipment.gridMode)
    return reject('The inverter operating mode differs from this drawing.');
  if(d.engineering?.equipment.some(a=>a.kind==='Battery')&&spec.hybrid===false)return reject('A battery is scheduled. Verify the required storage interface.');
  try{
    const replacement=replacePrimary(d,undefined,m);
    // Simulate locations only for an empty drawing. Never persist provisional inverter IDs.
    for(let n=count;n<=Math.min(50,count+(d.inverters.length?0:3));n++){
      const candidate=d.inverters.length?replacement:{...replacement,inverters:Array.from({length:n},(_,i)=>({id:'trial-'+i,x:0,y:0}))};
      const problem=networkError(candidate);
      if(problem)return reject(problem);
      const plan=propose(candidate,selected,cap,options);
      if(plan.error)return reject(plan.error);
      const checks=electricalReport(plan.next,plan.review);
      const c=checks.capacity;
      const reasons=checks.findings.filter(f=>f.level==='Limit'||f.actual!=null).map(f=>f.text);
      if(!reasons.length&&plan.review.rows.some(r=>r.inv>=0&&r.issues.some(i=>/orientation|revision/i.test(i.text))))
        reasons.push('Check mixed orientations or module revisions on existing circuits.');
      const missing=plan.review.findings.filter(f=>f.level==='Missing').map(f=>f.text);
      if(!spec.inputImp||!spec.inputIsc||[...spec.inputImp,...spec.inputIsc].includes(null))missing.push('Per-input current limits incomplete.');
      if(!spec.acPhase||!spec.acMinV||!spec.acMaxV||!d.engineering?.phases||!d.engineering?.acV)missing.push('AC compatibility needs verification.');
      if(!spec.gridMode)missing.push('Operating mode unspecified.');
      if(!spec.pvDesign)missing.push('Confirm conventional string architecture.');
      if(!d.ratings||!d.equipment?.module&&!d.ratings?.systemV)missing.push('Verify module values.');
      if(d.engineering?.equipment.some(a=>a.kind==='Battery'))missing.push('Verify battery and inverter pairing separately.');
      if(n===count||c.connectedDc>result.kw)Object.assign(result,{count:n,connected:c.connectedCount,kw:c.connectedDc,
        complete:!reasons.length&&c.connectedCount===d.panels.length,reasons,unknown:[...new Set(missing)],notes:plan.notes});
      if(d.inverters.length||result.complete||reasons.length)break;
    }
    return result;
  }catch(error){return reject((error as Error).message);}
}

// Coverage precedes equipment count. Unresolved limits always rank last.
export function compareCandidates(a:Candidate,b:Candidate){
  return Number(!!a.reasons.length)-Number(!!b.reasons.length)||b.kw-a.kw||
    a.unknown.length-b.unknown.length||a.count-b.count||Number(b.current)-Number(a.current)||
    a.label.localeCompare(b.label,undefined,{numeric:true});
}
