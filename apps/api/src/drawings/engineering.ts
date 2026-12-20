import {inverterName} from './inverterName';
import {protectionKinds} from '../projects/equipment-types';
import {acFeeder,trackerMargins} from './power-flow';
import {feedId,outputId,newEngineering,type Engineering} from './topology';
import {sizing,type Finding,type Sizing} from './sizing';

type Doc=Parameters<typeof sizing>[0];
type Row=Sizing['rows'][number];
type Route=Engineering['routes'][number];
type Conductor=Engineering['conductors'][number];
type Feed={id:string;label:string;rows:Row[]};
export const scopeNote='Preliminary engineering screening only. DC drop uses STC operating current and equal return length. AC assumes balanced loads. Battery, optimizer and protection coordination require specialist review. No jurisdiction or construction approval.';
export function circuitFeeds(d:Doc,rows:Row[]){
  const feeds:Feed[]=[],outputs=new Map<string,Feed>();
  for(const row of rows){
    const {s,inv}=row;
    if(inv<0)continue;
    const box=d.engineering?.combiners.find(c=>c.id===s.combiner?.id);
    const label=inverterName(d,inv)+' / MPPT '+s.mppt+' · P'+(s.port??1);
    feeds.push({id:feedId(s),label:s.name+' → '+(box?box.name+' · IN '+s.combiner!.input:label),rows:[row]});
    const id=outputId(s,d.engineering);
    if(id&&box){
      const entry=outputs.get(id)??{id,label:box.name+(box.mode==='Combined'?' · BUS':' · OUT '+s.combiner!.input)+' → '+label,rows:[]};
      entry.rows.push(row);
      outputs.set(id,entry);
    }
  }
  return feeds.concat([...outputs.values()]);
}
const above=(a:number,b:number)=>a-b>1e-8;
const total=(rows:Row[],key:'imp'|'isc')=>rows.reduce((sum,r)=>sum+r[key],0);

// All conductor properties and correction factors are explicit project inputs.
export function evaluateCable(c:Conductor,r:Route,imp:number,isc:number,vmp:number){
  if(!c.source||!c.amps||!c.resistance||c.alpha===undefined||!r.method||!r.source||
    !r.length||r.temperature===undefined||!r.factor||!r.maxDrop||!r.designA||!r.protection||!vmp||!imp)return;
  const resistance=c.resistance*(1+c.alpha*(r.temperature-20));
  const ampacity=c.amps*r.factor;
  const drop=2*r.length/1000*resistance*imp;
  const percent=100*drop/vmp;
  const errors:string[]=[];
  if(above(isc,r.designA))errors.push('Design current below string Isc total');
  if(above(r.designA,r.protection))errors.push('Protection below design current');
  if(above(r.protection,ampacity))errors.push('Protection above corrected ampacity');
  if(above(percent,r.maxDrop))errors.push('Voltage drop above route limit');
  return {conductor:c.id,area:c.area,ampacity,drop,percent,resistance,errors};
}
function routeResult(f:Feed,e:Engineering,findings:Finding[]){
  const {id,label,rows}=f;
  const route=e.routes.find(r=>r.feed===id);
  const imp=total(rows,'imp'),isc=total(rows,'isc'),vmp=Math.min(...rows.map(r=>r.vmp));
  const warn=(level:Finding['level'],text:string)=>findings.push({level,text:label+' · '+text,stringId:rows[0].s.id});
  const candidates=e.conductors.map(c=>route&&evaluateCable(c,route,imp,isc,vmp))
    .filter(c=>c!==undefined).sort((a,b)=>a.area-b.area);
  const proposed=candidates.find(c=>!c.errors.length);
  const applied=route?.override?candidates.find(c=>c.conductor===route.override):proposed;
  if(!candidates.length)warn('Missing','Unknown cable sizing. Complete the route, protection and conductor inputs with sources.');
  else if(!proposed)warn('Limit','No suitable conductor. '+[...new Set(candidates.flatMap(c=>c.errors))].join(' · '));
  if(route?.override){
    warn('Review','Conductor override · '+(route.reason||'reason missing'));
    if(!applied)warn('Missing','Override has incomplete data.');
    for(const err of applied?.errors??[])warn('Limit',err);
  }
  return {id,label,imp,isc,vmp,route,candidates,proposed,applied};
}
export function electricalReport(d:Doc,base=sizing(d)){
  const e=d.engineering??newEngineering();
  const findings=[...base.findings];
  const flag=(level:Finding['level'],text:string)=>findings.push({level,text});
  const provenance=(a:{catalog?:{label:string;version:number};source:string})=>a.catalog?[a.catalog.label+' R'+a.catalog.version,a.source].filter(Boolean).join(' · '):a.source;
  const bom:{item:string;quantity:number;unit:string;source:string}[]=[];
  function add(item:string,quantity:number,source:string,unit='ea'){
    const row=bom.find(b=>b.item===item&&b.source===source&&b.unit===unit);
    if(row)row.quantity+=quantity;
    else bom.push({item,quantity,unit,source});
  }
  if(!d.ratings)flag('Missing','Reference ratings only. Confirm module and inverter datasheets.');
  else if(d.equipment&&(!d.equipment.module||!d.equipment.inverter))
    flag('Review','Confirm the '+(d.equipment.module?'inverter':'module')+' ratings against the datasheet. No catalog revision selected.');
  if(!e.basis)flag('Missing','Record the design basis, ratings and temperature sources.');
  if(!d.strings.length||d.strings.some(s=>!s.inverter||!s.panels.length))flag('Missing','String configuration is incomplete.');
  if(d.panels.length!==d.strings.reduce((n,s)=>n+s.panels.length,0))flag('Missing','Some modules are unassigned.');
  for(const p of d.panels){
    const m=p.variant??d.equipment?.module;
    add('Module · '+(m?.label??base.r.watts+' W'),1,m?m.id+' R'+m.version:e.basis||'Unverified');
  }
  for(const v of base.inverters){
    const m=d.equipment?.inverter;
    add('Inverter · '+(m?.label??base.r.acKw+' kW'),1,m?m.id+' R'+m.version:e.basis||'Unverified');
    for(const t of v.inputs)if(t.limit.source!==undefined&&!t.limit.source)flag('Missing',v.name+' / MPPT '+t.mppt+' · Missing tracker source.');
  }
  const routes=circuitFeeds(d,base.rows).map(f=>routeResult(f,e,findings));
  for(const r of routes){
    const c=e.conductors.find(c=>c.id===r.applied?.conductor);
    if(c&&r.route?.length)add('DC cable · '+c.name+' · '+c.material+' '+c.area+' mm²',2*r.route.length,provenance(c),'m');
    if(r.route?.protection)add('DC protection · '+r.route.protection+' A',1,r.route.source);
  }
  const combiners=e.combiners.map(b=>{
    const rows=base.rows.filter(r=>r.s.combiner?.id===b.id);
    const isc=b.mode==='Combined'?total(rows,'isc'):Math.max(0,...rows.map(r=>r.isc));
    const cold=rows.length&&rows.every(r=>r.cold!==undefined)?Math.max(...rows.map(r=>r.cold!)):undefined;
    if(!rows.length)flag('Review',b.name+' · No connected strings.');
    if(!b.source||!b.maxA||!b.maxV||cold===undefined)flag('Missing',b.name+' · Incomplete ratings, cold voltage or source.');
    if(b.maxA&&above(isc,b.maxA))flag('Limit',b.name+' · Output Isc exceeds current rating.');
    if(b.maxV&&cold!==undefined&&above(cold,b.maxV))flag('Limit',b.name+' · Cold Voc exceeds voltage rating.');
    add('Combiner · '+b.name,1,provenance(b));
    return {...b,used:rows.length,isc,cold};
  });
  const acKw=base.r.acKw*d.inverters.length;
  const kva=e.pf?acKw/e.pf:undefined;
  const acA=kva&&e.acV&&e.phases?kva*1000/(e.acV*(e.phases===3?Math.sqrt(3):1)):undefined;
  if(acA===undefined)flag('Missing','AC output current unknown. Enter line voltage, phase count and power factor.');
  const boards=(e.boards??[]).map(b=>{
    const parent=e.boards?.find(v=>v.id===b.upstream);
    const origin=parent?.role==='Meter DB'?e.boards?.find(v=>v.id===parent.upstream):parent;
    const count=(origin??b).inlets.length;
    const current=acA==null||!d.inverters.length?undefined:acA*count/d.inverters.length;
    if(b.role==='Solar DB'||b.role==='Main DB'){
      if(!b.solarBreaker)flag('Missing',b.name+' · Enter the solar breaker rating.');
      else{
        add('Solar breaker · '+b.name+' · '+b.solarBreaker+' A',1,b.source);
        if(current!=null&&above(current,b.solarBreaker))flag('Limit',b.name+' · Connected AC current exceeds solar breaker rating.');
      }
    }
    if(!count)flag('Review',b.name+' · No connected inverter outputs.');
    if(!b.source||!b.volts||!b.amps||current==null)flag('Missing',b.name+' · Check AC basis, voltage, current rating and source.');
    if(e.acV&&b.volts&&above(e.acV,b.volts))flag('Limit',b.name+' · AC voltage exceeds board rating.');
    if(current!=null&&b.amps&&above(current,b.amps))flag('Limit',b.name+' · Connected AC current exceeds board rating.');
    add('AC distribution board · '+b.name,1,b.source);
    return {...b,current,used:parent?1:b.inlets.length,kw:count*base.r.acKw};
  });
  const feeder=acFeeder(e,acA);
  if(e.feeder){
    const c=e.conductors.find(c=>c.id===e.feeder!.conductor);
    if(!feeder)flag('Missing','AC feeder · Complete voltage, phases, power factor, conductor ratings and sources.');
    else for(const error of feeder.errors)flag('Limit','AC feeder · '+error);
    if(c&&e.phases)add('AC feeder · '+c.name+' · '+c.area+' mm²',e.feeder.length*(e.phases===3?3:2),provenance(c),'m');
    add('AC feeder protection · '+e.feeder.protection+' A',1,e.feeder.source);
  }
  const peakDc=Math.max(0,...routes.map(r=>r.isc));
  const cold=base.rows.length&&base.rows.every(r=>r.cold!==undefined)?Math.max(...base.rows.map(r=>r.cold!)):undefined;
  const batteries=e.equipment.filter(a=>a.kind==='Battery');
  const summary={
    batteryUnits:batteries.reduce((n,a)=>n+a.quantity,0),
    nominalKwh:batteries.length&&batteries.every(a=>a.capacity!==undefined)?batteries.reduce((n,a)=>n+a.quantity*a.capacity!,0):undefined,
    optimizers:e.equipment.filter(a=>a.kind==='Optimizer').reduce((n,a)=>n+a.quantity,0),
    mountingUnits:e.equipment.filter(a=>a.kind==='Mounting structure').reduce((n,a)=>n+a.quantity,0),
    drawnFrames:d.structures?.length??0
  };
  for(const a of e.equipment){
    add(a.kind+' · '+a.name,a.quantity,provenance(a));
    const ac=a.kind==='AC protection'||a.kind==='Transformer';
    const voltage=ac?e.acV:cold;
    const current=ac?acA:peakDc;
    if(!a.source)flag('Missing',a.name+' · Missing rating source.');
    if(a.kind==='Mounting structure'||a.kind==='Other'){
      if(a.kind==='Mounting structure'&&summary.mountingUnits!==summary.drawnFrames)flag('Review','Scheduled mounting units and drawn frames differ. Check kit coverage.');
      continue;
    }
    if(a.kind==='Battery'&&!a.capacity)flag('Missing',a.name+' · Enter the nominal energy per battery.');
    if(protectionKinds.some(k=>k===a.kind)){
      flag('Review',a.name+' · '+a.kind+' scheduled. Verify circuit assignment and protective coordination separately.');
      continue;
    }
    if(a.kind==='Battery'||a.kind==='Optimizer'){
      flag('Review',a.name+' · '+a.kind+' inventory only. Manufacturer compatibility unverified.');
      continue;
    }
    if(!voltage||!current||!a.volts||!a.amps||a.kind==='Transformer'&&!a.capacity)
      flag('Missing',a.name+' · Incomplete equipment or circuit ratings.');
    if(voltage&&a.volts&&above(voltage,a.volts))flag('Limit',a.name+' · Voltage exceeds rating.');
    if(current&&a.amps&&above(current,a.amps))flag('Limit',a.name+' · Current exceeds rating.');
    if(a.kind==='Transformer'&&kva&&a.capacity&&above(kva,a.capacity))flag('Limit',a.name+' · AC demand exceeds transformer kVA.');
  }
  for(const kind of ['AC protection','DC isolator'])if(!e.equipment.some(a=>a.kind===kind))flag('Missing',kind+' · No equipment recorded.');
  return {method:'SC-E1',assumptions:d.engineering,climate:d.climate,equipment:d.equipment,ratings:base.r,
    variants:[...new Map(d.panels.filter(p=>p.variant).map(p=>[p.variant!.id+'/'+p.variant!.version,p.variant!])).values()],
    strings:base.rows,trackers:base.inverters.map(v=>({...v,inputs:v.inputs.map(({group,...t})=>({...t,strings:group.map(r=>r.s.id)}))})),
    margins:trackerMargins(base),feeder,routes,combiners,boards,summary,ac:{acKw,kva,acA},bom,findings,scope:scopeNote,
    approval:{status:'Blocked',reasons:[...findings.map(f=>f.text),'Independent engineering review and jurisdiction checks required.']}};
}
export type ElectricalReport=ReturnType<typeof electricalReport>;
