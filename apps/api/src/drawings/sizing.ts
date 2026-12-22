import {inverterName} from './inverterName';
import {inputCount} from './topology';
import {moduleAngles} from './inclination';
import {reference} from './ratings';
import type {validateSave} from './validation';
type Drawing=Pick<ReturnType<typeof validateSave>['drawing'],'ratings'|'panels'|'strings'|'inverters'|'structures'|'equipment'|'engineering'|'climate'> & {roof?:{loosePanelAzimuth?:number;north?:number}};
function cap(a?:number,b?:number){return a===undefined?b:b===undefined?a:Math.min(a,b);}
function limits(d:Drawing,inverter:string|null,mppt:number){
  const r=d.ratings??reference;
  const t=d.engineering?.trackers.find(t=>t.inverter===inverter&&t.mppt===mppt);
  return {maxV:cap(r.maxV,t?.maxV),maxImp:cap(d.equipment?.mpptImp?.[mppt-1]??r.maxImp,t?.maxImp),
    maxIsc:cap(d.equipment?.mpptIsc?.[mppt-1]??r.maxIsc,t?.maxIsc),
    minMppt:Math.max(r.minMppt??0,t?.minMppt??0)||undefined,maxMppt:cap(r.maxMppt,t?.maxMppt),ports:inputCount(d,inverter,mppt),source:t?.source};
}

export type Finding={level:'Limit'|'Review'|'Missing';text:string;stringId?:string};
export function kw(modules:number|string[]|Drawing['panels'],d:Drawing){
  const watts=(d.ratings??reference).watts;
  if(typeof modules==='number')return modules*watts/1000;
  let total=0;
  for(const item of modules)total+=(typeof item==='string'?d.panels.find(p=>p.id===item):item)?.variant?.watts??watts;
  return total/1000;
}
export function adjusted(volts:number,coefficient?:number,temperature?:number){
  if(coefficient===undefined||temperature===undefined)return undefined;
  return volts*(1+coefficient*(temperature-25)/100);
}
const exceeds=(a:number,b:number)=>a-b>1e-8;
// Supplement missing datasheet fields without modifying pinned catalog revisions.
export function thermalKey(d:Drawing,variant?:NonNullable<Drawing['panels'][number]['variant']>){
  const pin=variant??d.equipment?.module;
  if(pin)return pin.id+'/'+pin.version;
  const m=d.ratings??reference;
  return [d.ratings?'manual':'reference',m.watts,m.voc,m.vmp,m.imp,m.isc].join('/');
}
export function thermalModels(d:Drawing){
  const byId=new Map(d.panels.map(p=>[p.id,p.variant]));
  const models=new Map<string,{model:string;name:string;vocCoeff?:number;vmpCoeff?:number}>();
  for(const s of d.strings)for(const id of s.panels){
    const v=byId.get(id),spec=v??d.ratings??reference,model=thermalKey(d,v);
    if(!models.has(model))models.set(model,{model,name:v?.label??d.equipment?.module?.label??(d.ratings?'Manual module':'Reference module'),
      vocCoeff:spec.vocCoeff,vmpCoeff:spec.vmpCoeff});
  }
  return [...models.values()];
}
export function sizing(d:Drawing) {
  const extra=new Map(d.engineering?.thermal?.map(t=>[t.model,t]));
  const withCoefficients=<T extends {vocCoeff?:number;vmpCoeff?:number}>(spec:T,key:string)=>{
    const t=extra.get(key);
    return t?{...spec,vocCoeff:spec.vocCoeff??t.vocCoeff,vmpCoeff:spec.vmpCoeff??t.vmpCoeff}:spec;
  };
  const r=withCoefficients(d.ratings??reference,thermalKey(d));
  const coldVoc=adjusted(r.voc,r.vocCoeff,d.climate?.coldC);
  const hotVmp=adjusted(r.vmp,r.vmpCoeff,d.climate?.hotC);
  const coldVmp=adjusted(r.vmp,r.vmpCoeff,d.climate?.coldC);
  const findings:Finding[]=[];
  const missing:string[]=[];
  if(!d.climate)missing.push('cell temperatures');
  if(r.vocCoeff===undefined)missing.push('Voc coefficient');
  if(r.vmpCoeff===undefined)missing.push('Vmp coefficient');
  if(!r.systemV)missing.push('module system voltage');
  if(!r.minMppt||!r.maxMppt)missing.push('MPPT voltage range');
  if(!r.maxImp)missing.push('MPPT operating current');
  if(!r.maxIsc)missing.push('MPPT short-circuit current');
  if(!r.maxKw)missing.push('inverter PV power limit');
  if(d.panels.length&&missing.length)findings.push({level:'Missing',text:'Unchecked inputs · '+missing.join(', ')});
  // This is a data consistency flag, not an electrical design tolerance.
  if(d.panels.length&&Math.abs(r.imp*r.vmp-r.watts)>r.watts*.01)
    findings.push({level:'Review',text:`Vmp × Imp gives ${(r.imp*r.vmp).toFixed(2)} W versus ${r.watts} W rated. Check the module data.`});
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const orientation=new Map(d.panels.map(p=>{
    const {tilt,azimuth}=moduleAngles(p,p.structureId?frames.get(p.structureId):{tilt:0,azimuth:((d.roof?.loosePanelAzimuth??180)+(p.rotationDeg??0))%360});
    return [p.id,p.structureId||p.inclination?tilt+'/'+(tilt?azimuth%360:0):undefined];
  }));
  const byId=new Map(d.panels.map(p=>[p.id,p]));
  const rows=d.strings.map(s=>{
    const n=s.panels.length;
    const limit=limits(d,s.inverter,s.mppt);
    const inv=d.inverters.findIndex(i=>i.id===s.inverter);
    const specs=s.panels.map(id=>{
      const v=byId.get(id)?.variant;
      return v?withCoefficients(v,thermalKey(d,v)):r;
    });
    const voc=specs.reduce((v,m)=>v+m.voc,0),vmp=specs.reduce((v,m)=>v+m.vmp,0);
    const thermal=(key:'voc'|'vmp',temp?:number)=>{
      const values=specs.map(m=>adjusted(m[key],key==='voc'?m.vocCoeff:m.vmpCoeff,temp));
      return !n||values.includes(undefined)?undefined:(values as number[]).reduce((a,b)=>a+b,0);
    };
    const cold=thermal('voc',d.climate?.coldC),hot=thermal('vmp',d.climate?.hotC),upper=thermal('vmp',d.climate?.coldC);
    const system=specs.every(m=>m.systemV)?Math.min(...specs.map(m=>m.systemV!)):undefined;
    const issues:Finding[]=[];
    function warn(text:string,level:Finding['level']='Review'){
      issues.push({level,text:s.name+(inv>=0?' · '+inverterName(d,inv)+' / MPPT '+s.mppt:'')+' · '+text,stringId:s.id});
    }
    function check(label:string,value:number|undefined,limit:number|undefined,min=false,absolute=false) {
      if(value===undefined||limit===undefined)return;
      if(min?exceeds(limit,value):exceeds(value,limit))
        warn(`${label} ${value.toFixed(2)} V ${min?'below':'above'} ${limit} V`,absolute?'Limit':'Review');
    }
    if(n) {
      if(inv>=0&&d.climate&&specs.some(m=>m.vmpCoeff===undefined))warn('Vmp temperature coefficient missing. Hot and cold MPPT voltage checks skipped.','Missing');
      if(new Set(specs.map(m=>'id' in m?m.id:'base')).size>1)warn('Mixed module revisions · verify compatibility before wiring.');
      if(new Set(s.panels.map(id=>orientation.get(id))).size>1)warn('Mixed or unknown mounting orientations.');
      check('STC Voc / module',voc,system,false,true);
      check('Cold Voc / module',cold,system,false,true);
      if(inv>=0) {
        check('STC Voc / inverter',voc,limit.maxV,false,true);
        check('Cold Voc / inverter',cold,limit.maxV,false,true);
        check('STC Vmp',vmp,limit.minMppt,true);
        check('STC Vmp',vmp,limit.maxMppt);
        check('Hot Vmp',hot,limit.minMppt,true);
        check('Cold Vmp',upper,limit.maxMppt);
      }
    }
    findings.push(...issues);
    const reason=(field:'vocCoeff'|'vmpCoeff')=>!n?'Empty string':[
      !d.climate?'Set cell °C':'',
      specs.some(m=>m[field]==null)?'Add '+(field==='vocCoeff'?'Voc':'Vmp')+' %/°C':''
    ].filter(Boolean).join(' + ')||undefined;
    return {s,n,inv,voc,vmp,cold,hot,upper,coldReason:reason('vocCoeff'),hotReason:reason('vmpCoeff'),imp:Math.max(0,...specs.map(m=>m.imp)),isc:Math.max(0,...specs.map(m=>m.isc)),power:specs.reduce((sum,m)=>sum+m.watts,0)/1000,issues};
  });
  const inverters=d.inverters.map((v,i)=>{
    const connected=rows.filter(row=>row.inv===i&&row.n);
    const power=connected.reduce((sum,row)=>sum+row.power,0);
    const name=inverterName(d,i);
    if(!connected.length)findings.push({text:name+' · No connected strings.',level:'Review'});
    if(r.maxKw&&exceeds(power,r.maxKw))findings.push({text:`${name} · ${power.toFixed(3)} kWp above ${r.maxKw} kWp PV rating`,level:'Limit'});
    const inputs=Array.from({length:d.equipment?.trackers??2},(_,i)=>i+1).map(mppt=>{
      const group=connected.filter(row=>row.s.mppt===mppt);
      const imp=group.reduce((sum,row)=>sum+row.imp,0);
      const isc=group.reduce((sum,row)=>sum+row.isc,0);
      const label=name+' / MPPT '+mppt;
      const issues:Finding[]=[];
      const limit=limits(d,v.id,mppt);
      if(group.length>1){
        const directions=new Set(group.flatMap(row=>row.s.panels.map(id=>orientation.get(id))).filter(Boolean));
        if(directions.size>1)issues.push({level:'Review',text:label+' · Different mounting orientations across parallel strings. Review '+group.map(row=>row.s.name).join(', ')+'.'});
      }
      if(group.length>1&&new Set(group.map(r=>r.vmp.toFixed(6))).size>1)
        issues.push({level:'Review',text:label+' · Parallel strings have different STC operating voltages.'});
      if(group.length&&limit.minMppt&&limit.maxMppt&&limit.minMppt>=limit.maxMppt)
        issues.push({level:'Limit',text:label+' · No common MPPT voltage range.'});
      if(limit.maxImp&&exceeds(imp,limit.maxImp))issues.push({level:'Review',text:`${label} · Imp ${imp.toFixed(2)} A above ${limit.maxImp} A operating limit`});
      if(limit.maxIsc&&exceeds(isc,limit.maxIsc))issues.push({level:'Limit',text:`${label} · Isc ${isc.toFixed(2)} A above ${limit.maxIsc} A short-circuit limit`});
      for(const issue of issues) {
        issue.stringId=group[0]?.s.id;
        findings.push(issue);
        for(const row of group)row.issues.push(issue);
      }
      return {mppt,group,imp,isc,issues,limit};
    });
    return {id:v.id,name,power,ratio:power/r.acKw,inputs};
  });
  const range=r.minMppt&&r.maxMppt?{
    min:Math.ceil(r.minMppt/(hotVmp??r.vmp)-1e-10),
    max:Math.floor(Math.min(Math.min(r.maxV,r.systemV??Infinity)/(coldVoc??r.voc),r.maxMppt/(coldVmp??r.vmp))+1e-10),
    thermal:hotVmp!==undefined&&coldVoc!==undefined
  }:undefined;
  return {r,rows,inverters,findings,range,missing};
}
export type Sizing=ReturnType<typeof sizing>;
