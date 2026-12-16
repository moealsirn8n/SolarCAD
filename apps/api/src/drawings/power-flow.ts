import type {Engineering} from './engineering-schema';
import type {Sizing} from './sizing';

// A single balanced feeder at the inverter bus. Positive X assumes lagging current.
export function acFeeder(e:Engineering,current?:number){
  const f=e.feeder;
  const c=e.conductors.find(c=>c.id===f?.conductor);
  if(!f||!c?.source||!c.resistance||!c.amps||c.alpha===undefined||!current||!e.phases||!e.acV||!e.pf)return;
  const r=c.resistance*(1+c.alpha*(f.temperature-20))*f.length/1000;
  const x=f.reactance*f.length/1000;
  const drop=(e.phases===3?Math.sqrt(3):2)*current*(r*e.pf+x*Math.sqrt(1-e.pf**2));
  const percent=100*drop/e.acV;
  const lossKw=(e.phases===3?3:2)*current**2*r/1000;
  const ampacity=c.amps*f.factor;
  const errors:string[]=[];
  if(percent>f.maxDrop+1e-8)errors.push('Voltage change exceeds the entered limit.');
  if(current>f.protection+1e-8)errors.push('Plant current exceeds protection rating.');
  if(f.protection>ampacity+1e-8)errors.push('Protection exceeds corrected ampacity.');
  return {name:c.name,current,ampacity,drop,percent,lossKw,errors};
}

export function trackerMargins(base:Sizing){
  return base.inverters.flatMap(v=>v.inputs.filter(i=>i.group.length).map(t=>{
    const {limit,group}=t;
    const margin=(key:'cold'|'hot'|'upper',bound?:number,low=false)=>{
      if(bound===undefined||group.some(r=>r[key]===undefined))return;
      return Math.min(...group.map(r=>low?r[key]!-bound:bound-r[key]!));
    };
    return {name:v.name,mppt:t.mppt,strings:group.length,kw:group.reduce((s,r)=>s+r.power,0),
      cold:margin('cold',limit.maxV),hot:margin('hot',limit.minMppt,true),upper:margin('upper',limit.maxMppt),
      imp:limit.maxImp===undefined?undefined:limit.maxImp-t.imp,
      isc:limit.maxIsc===undefined?undefined:limit.maxIsc-t.isc};
  }));
}
