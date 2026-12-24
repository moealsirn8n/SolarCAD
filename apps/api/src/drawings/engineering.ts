import {acDemand,installationReview} from './installation';
import {correction} from './installation-calculations';
import {electricalPaths,acCompatibility} from './electrical-paths';
import {inverterName} from './inverterName';
import {protectionKinds} from '../projects/equipment-types';
import {acFeeder,trackerMargins} from './power-flow';
import {feedId,outputId,newEngineering,type Engineering} from './topology';
import {sizing,delta,scheduledDc,optimizerProfile,type Finding,type Sizing} from './sizing';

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
  const factor=correction(r);
  if(!c.source||!c.amps||!c.resistance||c.alpha===undefined||!r.method||!r.source||
    !r.length||r.temperature===undefined||!factor||!r.maxDrop||!r.designA||!r.protection||!vmp||!imp)return;
  const resistance=c.resistance*(1+c.alpha*(r.temperature-20));
  const ampacity=c.amps*factor;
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
  const warn=(level:Finding['level'],text:string)=>findings.push({level,text:label+' · '+text,stringId:rows[0].s.id,strings:rows.map(r=>r.s.id)});
  const candidates=e.conductors.map(c=>route&&evaluateCable(c,route,imp,isc,vmp))
    .filter(c=>c!==undefined).sort((a,b)=>a.area-b.area);
  const proposed=candidates.find(c=>!c.errors.length);
  const applied=route?.override?candidates.find(c=>c.conductor===route.override):proposed;
  if(route&&!candidates.length){
    const rated=e.conductors.find(c=>c.id===route.override);
    const k=correction(route);
    if(route.designA&&above(isc,route.designA))warn('Limit','Design current below string Isc total.');
    if(route.protection&&above(Math.max(isc,route.designA??0),route.protection))warn('Limit','Protection below required current.');
    if(k&&rated?.amps&&above(Math.max(isc,route.designA??0,route.protection??0),k*rated.amps))warn('Limit','Override corrected ampacity exceeded.');
  }
  if(!candidates.length)warn('Missing','Unknown cable sizing. Complete the route, protection and conductor inputs with sources.');
  else if(!proposed)warn(candidates.every(c=>c.errors.some(msg=>!msg.includes('Voltage drop')))?'Limit':'Review','No suitable conductor. '+[...new Set(candidates.flatMap(c=>c.errors))].join(' · '));
  if(route?.override){
    warn('Review','Conductor override · '+(route.reason||'reason missing'));
    if(!applied)warn('Missing','Override has incomplete data.');
    for(const err of applied?.errors??[])warn(err.includes('Voltage drop')?'Review':'Limit',err);
  }
  return {id,label,imp,isc,vmp,route,candidates,proposed,applied};
}
export function electricalReport(d:Doc,base=sizing(d)){
  const e=d.engineering??newEngineering();
  const network=electricalPaths(e,base);
  const findings=[...base.findings,...network.issues,...acCompatibility(d.equipment,e)];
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
  const optimized=optimizerProfile(d).active;
  const routes=(optimized?[]:circuitFeeds(d,base.rows)).map(f=>routeResult(f,e,findings));
  for(const r of routes){
    const c=e.conductors.find(c=>c.id===r.applied?.conductor);
    if(c&&r.route?.length)add('DC cable · '+c.name+' · '+c.material+' '+c.area+' mm²',2*r.route.length,provenance(c),'m');
    if(r.route?.protection)add('DC protection · '+r.route.protection+' A',1,r.route.source);
  }
  function dcVoltage(name:string,source:string,rating:number|undefined,rows:Row[]){
    if(optimized){flag('Missing',name+' · Verify optimizer string output against DC voltage rating.');return;}
    for(const row of rows){
      if(!row.n)continue;
      const path=name+' · '+row.s.name+(row.inv<0?'':' · '+base.inverters[row.inv].name+' / MPPT '+row.s.mppt);
      if(!rating||row.cold==null)findings.push({level:'Missing',text:path+' · '+(!rating?'DC voltage rating':'Cold Voc')+' not verified.',stringId:row.s.id});
      if(!rating)continue;
      for(const [label,v] of [['STC Voc',row.voc],['Cold Voc',row.cold]] as const)
        if(v!=null&&above(v,rating))findings.push({level:'Limit',stringId:row.s.id,...delta(v,rating,'V'),source:source||name,
          text:path+' · '+label+' '+v.toFixed(2)+' V exceeds voltage rating '+rating+' V.',
          fix:'Verify the DC path and select a higher rated device or shorten the series string.'});
    }
  }
  if(d.inverters.length&&!d.equipment?.inverter&&!e.trackerCount)
    flag('Missing','Independent MPPT count not verified. Confirm the legacy drawing profile in Strings & MPPT.');
  for(const v of base.inverters)for(const t of v.inputs)if(t.group.length){
    const prefix=v.name+' / MPPT '+t.mppt;
    if(!d.equipment?.mpptInputs&&!e.trackers.some(p=>p.inverter===v.id&&p.mppt===t.mppt&&p.ports))
      flag('Missing',prefix+' · Physical input count not verified. Confirm in the tracker profile.');
    const unknown=t.limit.sockets.filter(x=>t.group.some(r=>(r.s.port??1)===x.port)&&(!x.imp||!x.isc));
    if(unknown.length)flag('Missing',prefix+' · Input current limits not verified for '+unknown.map(x=>x.name).join(', ')+'. Tracker totals are checked separately.');
    if(t.group.length>1)flag('Missing',prefix+' · Confirm comparable shade exposure for parallel strings using the shade map.');
  }
  const combiners=e.combiners.map(b=>{
    const rows=base.rows.filter(r=>r.s.combiner?.id===b.id);
    const isc=b.mode==='Combined'?total(rows,'isc'):Math.max(0,...rows.map(r=>r.isc));
    const cold=rows.length&&rows.every(r=>r.cold!==undefined)?Math.max(...rows.map(r=>r.cold!)):undefined;
    if(!rows.length)flag('Review',b.name+' · No connected strings.');
    if(!b.source||!b.maxA||!b.maxV||cold===undefined)flag('Missing',b.name+' · Incomplete ratings, cold voltage or source.');
    if(!optimized&&b.maxA&&above(isc,b.maxA))findings.push({level:'Limit',source:provenance(b)||b.name,...delta(isc,b.maxA,'A'),
      strings:rows.map(row=>row.s.id),text:b.name+' · Output Isc exceeds current rating. '+isc.toFixed(2)+' A above '+b.maxA+' A · '+
        rows.map(r=>r.s.name+(r.inv>=0?' / '+base.inverters[r.inv].name+' / MPPT '+r.s.mppt:'')).join(', '),
      fix:'Reduce the parallel load or verify a higher rated combiner.'});
    dcVoltage(b.name,provenance(b),b.maxV,rows);
    add('Combiner · '+b.name,1,provenance(b));
    return {...b,used:rows.length,isc,cold};
  });
  const acKw=base.r.acKw*d.inverters.length;
  const kva=e.pf?acKw/e.pf:undefined;
  const acA=kva&&e.acV&&e.phases?kva*1000/(e.acV*(e.phases===3?Math.sqrt(3):1)):undefined;
  if(acA===undefined)flag('Missing','AC output current unknown. Enter line voltage, phase count and power factor.');
  const {perUnit}=acDemand(d,e,acA);
  const installation=installationReview(d,e,base,network,routes,acA,optimized);
  if(installation.enabled)findings.push(...installation.findings);
  for(const b of installation.branches){
    const c=e.conductors.find(x=>x.id===b.applied?.conductor);
    if(c&&b.applied?.complete&&b.route?.length&&e.phases)add('AC branch · '+c.name+' · '+c.area+' mm²',b.route.length*(e.phases===3?3:2),provenance(c),'m');
  }
  const boards=(e.boards??[]).map(b=>{
    const parent=e.boards?.find(v=>v.id===b.upstream);
    const incoming=network.outputs.filter(o=>o.legs.some(key=>key.startsWith('ac/'+b.id+'/')));
    const count=incoming.length;
    const strings=incoming.flatMap(o=>o.strings);
    const checkBoard=(condition:string,actual:number,rating:number,unit:string)=>{
      if(above(actual,rating))findings.push({level:'Limit',source:b.source||b.name,strings,stringId:strings[0],...delta(actual,rating,unit),
        text:b.name+' · '+condition+' · '+actual.toFixed(2)+' '+unit+' above '+rating+' '+unit+' · '+incoming.map(o=>o.name).join(', '),
        fix:'Check assigned inverter outputs, AC basis and board ratings before issue.'});
    };
    const current=perUnit==null?undefined:perUnit*count;
    if(b.role==='Solar DB'||b.role==='Main DB'){
      if(!b.solarBreaker)flag('Missing',b.name+' · Enter the solar breaker rating.');
      else{
        add('Solar breaker · '+b.name+' · '+b.solarBreaker+' A',1,b.source);
        if(current!=null)checkBoard('Connected AC current exceeds solar breaker rating.',current,b.solarBreaker,'A');
      }
    }
    if(!count)flag('Review',b.name+' · No connected inverter outputs.');
    if(!b.source||!b.volts||!b.amps||current==null)flag('Missing',b.name+' · Check AC basis, voltage, current rating and source.');
    if(e.acV&&b.volts)checkBoard('AC voltage exceeds board rating.',e.acV,b.volts,'V');
    if(current!=null&&b.amps)checkBoard('Connected AC current exceeds board rating.',current,b.amps,'A');
    add('AC distribution board · '+b.name,1,b.source);
    return {...b,current,used:parent?1:b.inlets.length,kw:count*base.r.acKw};
  });
  const feeder=acFeeder(e,acA);
  if(e.feeder){
    const c=e.conductors.find(c=>c.id===e.feeder!.conductor);
    if(!feeder)flag('Missing','AC feeder · Complete voltage, phases, power factor, conductor ratings and sources.');
    else for(const error of feeder.errors)flag('Limit','AC feeder · '+error);
    if(!e.installation?.branches?.length&&c&&e.phases)add('AC feeder · '+c.name+' · '+c.area+' mm²',e.feeder.length*(e.phases===3?3:2),provenance(c),'m');
    if(!e.installation?.branches?.length)add('AC feeder protection · '+e.feeder.protection+' A',1,e.feeder.source);
  }
  const peakDc=Math.max(0,...routes.map(r=>r.isc));
  const connected=base.rows.filter(r=>r.inv>=0&&r.n);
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
    const edge=network.legs.find(l=>l.devices.includes(a.id));
    if(edge){
      const members=connected.filter(r=>edge.strings.includes(r.s.id));
      const dc=edge.side==='DC';
      const amps=dc?(optimized?undefined:total(members,'isc')):
        perUnit!=null?perUnit*edge.inverters.length:undefined;
      const context=a.name+' · '+edge.label;
      const check=(key:string,actual:number|undefined,limit:number|undefined,unit:string)=>{
        if(actual==null||limit==null){
          findings.push({level:'Missing',strings:edge.strings,text:context+' · '+key+' not verified.',fix:'Check the circuit and documented equipment ratings.'});
        }else if(above(actual,limit))findings.push({level:'Limit',strings:edge.strings,stringId:edge.strings[0],
          ...delta(actual,limit,unit),source:provenance(a)||a.name,text:context+' · '+key+' '+actual.toFixed(2)+' '+unit+' above '+limit+' '+unit,
          fix:'Verify the assigned circuit, load and rating. Select a suitable device before issue.'});
      };
      if(dc)dcVoltage(a.name,provenance(a),a.volts,members);
      else check('AC voltage',e.acV,a.volts,'V');
      // SPD discharge ratings are not continuous circuit current ratings.
      if(a.kind!=='SPD')check(dc?'Circuit Isc':'AC current',amps,a.amps,'A');
      if(a.kind==='Transformer')check('Apparent power',e.pf?base.r.acKw*edge.inverters.length/e.pf:undefined,a.capacity,'kVA');
      if(!a.source&&!a.catalog)flag('Missing',context+' · Missing rating source.');
      if(protectionKinds.some(k=>k===a.kind)||a.kind==='AC protection')
        flag('Review',context+' · Verify protection coordination separately.');
      continue;
    }
    const ac=a.kind==='AC protection'||a.kind==='Transformer';
    if(!a.feed&&(ac||protectionKinds.some(k=>k===a.kind)))flag('Missing',a.name+' · Circuit assignment not verified. Choose the actual circuit in Trace circuits.');
    const dc=scheduledDc(a);
    if(dc){
      dcVoltage(a.name,provenance(a),a.volts,connected);
      flag('Review',a.name+' · Screened against connected strings. Confirm actual circuit assignment.');
    }
    const voltage=ac?e.acV:undefined;
    const current=ac?acA:optimized?undefined:peakDc;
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
    if((!dc&&!voltage)||!current||!a.volts||!a.amps||a.kind==='Transformer'&&!a.capacity)
      flag('Missing',a.name+' · Incomplete equipment or circuit ratings.');
    if(voltage&&a.volts&&above(voltage,a.volts))flag('Limit',a.name+' · Voltage exceeds rating.');
    if(current&&a.amps&&above(current,a.amps))flag('Limit',a.name+' · Current exceeds rating.');
    if(a.kind==='Transformer'&&kva&&a.capacity&&above(kva,a.capacity))flag('Limit',a.name+' · AC demand exceeds transformer kVA.');
  }
  for(const kind of ['AC protection','DC isolator'])if(!e.equipment.some(a=>a.kind===kind))flag('Missing',kind+' · No equipment recorded.');
  return {network,installation,capacity:base.capacity,method:'SC-E1',assumptions:d.engineering,climate:d.climate,equipment:d.equipment,ratings:base.r,
    variants:[...new Map(d.panels.filter(p=>p.variant).map(p=>[p.variant!.id+'/'+p.variant!.version,p.variant!])).values()],
    strings:base.rows,trackers:base.inverters.map(v=>({...v,inputs:v.inputs.map(({group,...t})=>({...t,strings:group.map(r=>r.s.id)}))})),
    margins:trackerMargins(base),feeder,routes,combiners,boards,summary,ac:{acKw,kva,acA},bom,findings,scope:scopeNote,
    approval:{status:'Blocked',reasons:[...findings.map(f=>f.text),'Independent engineering review and jurisdiction checks required.']}};
}
export type ElectricalReport=ReturnType<typeof electricalReport>;
