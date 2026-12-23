import {panelDirections} from '../../../../api/src/drawings/solar';
import {allocate,type PlanOptions} from './allocation';
import {networkError} from '../../../../api/src/drawings/topology';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {panelShapes} from '../cad/levels';
import {adjusted,sizing,thermalKey,scheduledVoltage,optimizerProfile} from '../sizing';
import type {Circuit,Drawing,Panel} from '../model';
import {newCircuit,snake} from './wiring';

export function balanced(n:number,maximum:number){
  const count=Math.ceil(n/maximum);
  return Array.from({length:count},(_,i)=>Math.floor(n/count)+(i<n%count?1:0));
}

export function propose(original:Drawing,selection:string[]=[],cap=500,options:PlanOptions={}){
  // Rebalancing is an explicit opt-in. Never detach routed strings or combiner feeds.
  const d=options.rebalance?{...original,strings:original.strings.map(s=>
    s.inverter&&!s.combiner&&!s.positive?.length&&!s.negative?.length&&!s.jumpers?.length&&
    !original.engineering?.equipment.some(a=>a.feed?.startsWith(s.id+'/'))&&
    !original.engineering?.routes.some(route=>route.feed.startsWith(s.id+'/'))&&
    (!selection.length||s.panels.some(id=>selection.includes(id)))?{...s,inverter:null,port:undefined}:s)}:original;
  cap=Number.isInteger(cap)&&cap>0?Math.min(500,cap):500;
  const dcLimit=scheduledVoltage(d);
  const direction=panelDirections(d);
  const existing=new Set(d.strings.flatMap(s=>s.panels));
  const levels=new Map(d.roof.regions?.map(r=>[r.id,r]));
  const groups=new Map<string,Panel[]>(),keys=new Map<string,string>(),labels=new Map<string,string>();
  const report=sizing(d),{r}=report,notes=new Set<string>();
  if(optimizerProfile(d).active)return {next:original,review:sizing(original),changed:new Set<string>(),labels,
    error:'Use Manual for optimizer strings. Verify the optimizer output and vendor design rules before connecting.',notes:[] as string[]};
  const batches:{ids:string[];max:number;alternatives:number[]}[]=[];
  const eq=d.equipment;
  const source=(p:Panel)=>p.variant??r;
  for(const {p,level,points} of panelShapes(d)){
    const face=levels.get(level);
    const [tilt,azimuth]=direction.get(p.id)!.split('/').map(Number);
    const m=source(p);
    const key=[thermalKey(d,p.variant),m.voc,m.vmp,m.imp,m.isc,m.watts,m.systemV,m.vocCoeff,m.vmpCoeff,p.variant?.technology??eq?.technology,tilt,azimuth].join('|');
    keys.set(p.id,key);
    labels.set(p.id,(face?.name??'Main roof')+' · '+(tilt?tilt+'° / '+azimuth+'°':'Flat'));
    if(existing.has(p.id)||selection.length&&!selection.includes(p.id))continue;
    const batch=key+'|'+level;
    if(!groups.has(batch))groups.set(batch,[]);
    groups.get(batch)!.push({...p,x:(points[0].x+points[2].x)/2,y:(points[0].y+points[2].y)/2});
  }
  const trackers=report.inverters.filter(v=>!options.inverter||options.inverter===v.id).flatMap(v=>v.inputs.map(t=>({...t,id:v.id,name:v.name})));
  for(const group of groups.values()){
    const p=group[0],m=source(p),extra=d.engineering?.thermal?.find(x=>x.model===thermalKey(d,p.variant));
    const cold=adjusted(m.voc,m.vocCoeff??extra?.vocCoeff,d.climate?.coldC);
    const coeff=m.vmpCoeff??extra?.vmpCoeff;
    const high=adjusted(m.vmp,coeff,d.climate?.coldC),low=adjusted(m.vmp,coeff,d.climate?.hotC);
    const voc=Math.max(m.voc,cold??0),vmp=Math.max(m.vmp,high??0);
    if(!cold||!high||!low)notes.add('Incomplete temperature data. STC used for missing checks.');
    if(!m.systemV)notes.add('Module system voltage missing.');
    const bounds=trackers.filter(t=>t.group.length<t.limit.ports).map(t=>t.limit);
    const maxima=(bounds.length?bounds:[r]).map(t=>Math.floor(Math.min(
      Math.min(t.maxV??r.maxV,m.systemV??Infinity,dcLimit)/voc,(t.maxMppt??Infinity)/vmp,
      Math.min(r.maxKw??Infinity,eq?.trackerKw??Infinity,eq?.seriesKw??Infinity,(eq?.maxRatio??Infinity)*r.acKw)*1000/m.watts,cap,eq?.maxSeries??500)+1e-9));
    const maximum=Math.max(...maxima);
    if(!maximum){notes.add(group.length+' panels cannot fit the voltage or power limits.');continue;}
    batches.push({ids:snake(group,false),max:maximum,alternatives:[...new Set(maxima.filter(n=>n>0&&n<maximum))]});
  }
  const accepts=(s:Circuit)=>!s.inverter&&s.panels.length&&(!selection.length||s.panels.some(id=>selection.includes(id)));
  const prepare=(sizes:number[][])=>{
    const strings=d.strings.slice(),pending=strings.filter(accepts);
    let overflow=false;
    batches.forEach(({ids},i)=>{
      let start=0;
      for(const size of sizes[i]){
        if(strings.length>=100){overflow=true;break;}
        const s=newCircuit(strings,ids.slice(start,start+size));
        start+=size;strings.push(s);pending.push(s);
      }
    });
    const attempt=allocate({...d,strings},pending,keys,options);
    // A preview must never drop an existing feed, including during explicit rebalancing.
    const retained=original.strings.every((s,i)=>!s.inverter||strings[i].inverter||attempt.best.has(s.id));
    return {...attempt,strings,pending,overflow,retained};
  };
  const sizes=batches.map(b=>balanced(b.ids.length,b.max));
  let result=prepare(sizes);
  const target=result.pending.reduce((n,s)=>n+s.panels.length,0);
  // Try alternative partitions where a balanced split would strand a string.
  // Cap the search independently of the number of modules in a large drawing.
  let tries=0;
  for(const [i,b] of batches.entries()){
    if(result.count===target||tries>=16||result.overflow||!trackers.length)break;
    const count=sizes[i].length,n=b.ids.length;
    const alternatives=[...b.alternatives,...trackers.flatMap(t=>t.group.map(x=>x.n)),b.max,b.max-1,b.max-2];
    const variants=alternatives.flatMap(max=>{
      if(max<1||max>b.max)return [];
      const k=Math.floor(n/max),rest=n%max;
      if(k>100)return [];
      return [balanced(n,max),[...Array<number>(k).fill(max),...(rest?[rest]:[])]];
    });
    for(let more=1;more<=4&&count+more<=Math.min(n,100);more++)variants.push(balanced(n,Math.ceil(n/(count+more))));
    const tried=new Set([sizes[i].join()]);
    for(const next of variants){
      if(tried.has(next.join())||result.count===target||tries>=16)continue;
      tried.add(next.join());tries++;
      const candidate=prepare(sizes.map((v,j)=>i===j?next:v));
      if(candidate.retained&&(!result.retained||candidate.count>result.count)){result=candidate;sizes[i]=next;}
    }
  }
  if(!result.retained)return propose(original,selection,cap,{...options,rebalance:false});
  const changed=new Set<string>();
  const strings=result.strings.map((s,i)=>{
    const assigned=result.best.get(s.id);
    const old=original.strings[i];
    if(!old||assigned&&(old.inverter!==assigned.inverter||old.mppt!==assigned.mppt||(old.port??1)!==assigned.port))changed.add(s.id);
    else if(old)return old;
    return assigned?{...s,...assigned}:s;
  });
  const next={...original,strings},review=sizing(next);
  if(!d.equipment?.mpptInputs&&result.pending.length&&trackers.some(t=>!d.engineering?.trackers.some(p=>p.inverter===t.id&&p.mppt===t.mppt&&p.ports)))notes.add('Check manual MPPT profiles. Unspecified socket counts use the legacy one-input draft layout.');
  if(dcLimit<Infinity)notes.add('Unassigned DC device limit '+dcLimit+' V applied to every proposed string. Verify the actual DC paths.');
  if(!d.inverters.length&&result.pending.length)notes.add('Add an inverter to assign inputs.');
  if(result.overflow)notes.add('100-string drawing limit reached. Remaining panels left free.');
  const left=review.capacity.loose.length+review.capacity.free.length;
  if(left){
    notes.add(left+' panels disconnected or unassigned in this drawing.');
    if(result.count<target){
      notes.add('No compatible free input found · '+[...result.reasons].join(', ')+'.');
      notes.add((result.stopped?'Search budget reached. ':'')+'Try another length within the voltage window, a free independent MPPT or an additional inverter.');
    }
  }
  if(options.rebalance)notes.add('Preview includes reassignment of direct strings. Routed strings and combiners stay in place.');
  return {next,changed,labels,notes:[...notes],error:networkError(next),review};
}

export function circuitPath(d:Drawing,s:Circuit){
  const path=[{id:s.id,name:s.name}];
  const box=d.engineering?.combiners.find(b=>b.id===s.combiner?.id);
  if(box)path.push(box);
  if(!s.inverter)return path;
  path.push({id:s.inverter,name:inverterName(d,s.inverter)+' · MPPT '+s.mppt+' / '+(s.port??1)});
  const boards=d.engineering?.boards??[];
  let board=boards.find(b=>b.inlets.some(a=>a.inverter===s.inverter));
  while(board&&!path.some(a=>a.id===board!.id)){
    path.push(board);
    const id:string=board.id;
    board=boards.find(b=>b.upstream===id);
  }
  return path;
}
