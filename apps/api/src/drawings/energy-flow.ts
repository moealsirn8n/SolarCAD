import {electricalReport,circuitFeeds} from './engineering';
import {sizing} from './sizing';
import type {Scene} from './solar';

export type FlowSettings={
  series:boolean; cables:boolean; feeder:boolean; branches?:boolean;
  demand:number[]; gridLimit?:number;
  storage?:{usable:number;power:number;roundTrip:number};
};
export const flowScope='SC-Y2 · Preliminary estimate · Representative hourly PV, connected strings, independent inverter limits and AC load balance. Optional series sensitivity and scheduled wiring losses. No diode, nonlinear MPPT or battery aging model.';

type Doc=Parameters<typeof electricalReport>[0];
const empty=()=>({load:0,pv:0,direct:0,charge:0,discharge:0,imported:0,exported:0,curtailed:0,storageLoss:0,
  mismatch:0,dcWire:0,conversion:0,acWire:0,clipping:0,plantLimit:0});
type Ledger=ReturnType<typeof empty>;
const keys=Object.keys(empty()) as (keyof Ledger)[];
function add(a:Ledger,b:Ledger){for(const key of keys)a[key]+=b[key];}

export function energyFlow(doc:Doc,scene:Scene,options:FlowSettings,plant:number,efficiency:number){
  const base=sizing(doc),report=electricalReport(doc,base);
  const assigned=new Set(doc.strings.flatMap(s=>s.panels));
  if(!doc.inverters.length||assigned.size!==scene.panels.length||base.rows.some(r=>r.inv<0||!r.n))
    throw Error('Wired simulation needs every panel in a connected string. Review Electrical Design.');
  const ix=new Map(scene.panels.map((p,i)=>[p.id,i]));
  const strings=base.rows.map(r=>({...r,indexes:r.s.panels.map(id=>ix.get(id)!)}));
  const wires=options.cables?circuitFeeds(doc,base.rows).map((feed,i)=>{
    const {route,applied}=report.routes[i]??{};
    if(!route?.length||!applied||applied.errors.length)
      throw Error('Resolve DC route inputs and limits for '+feed.label+' before including cable losses.');
    return {strings:feed.rows.map(r=>base.rows.indexOf(r)),inv:feed.rows[0].inv,loop:2*route.length*applied.resistance/1000};
  }):[];
  if(options.branches&&(options.feeder||!report.installation.branches.length||report.network.outputs.some(p=>!p.reached)))
    throw Error('Choose one AC loss model and connect each inverter to the declared destination.');
  if(options.feeder&&(!report.feeder||report.feeder.errors.length))throw Error('Complete AC feeder inputs and resolve limits in Engineering first.');
  // Compute I²R once for each unique segment, including shared conductors. Use
  // generated AC kW at the design PF, never the nameplate maximum or load margin.
  const segments=options.branches?report.installation.branches.map(b=>{
    const e=doc.engineering;
    if(!b.applied?.complete||b.applied.errors.length||!b.route?.length||!b.applied.resistance||
      !e?.pf||!e.acV||!e.phases||!report.installation.perUnit||report.installation.stale||
      !e.installation?.source||!e.installation.reference||!e.installation.maxOutputA)
      throw Error('Complete Cable sizing and resolve cable limits for '+b.label+' before including circuit losses.');
    const amps=1000/(e.acV*e.pf*(e.phases===3?Math.sqrt(3):1));
    return {indices:b.inverters.map(id=>doc.inverters.findIndex(v=>v.id===id)),
      kwLoss:(e.phases===3?3:2)*amps**2*b.applied.resistance*b.route.length/1e6};
  }):[];
  const battery=options.storage;
  if(battery&&!report.summary.nominalKwh)throw Error('Add batteries with nominal kWh in the equipment schedule before enabling storage.');
  const capacity=battery?report.summary.nominalKwh!*battery.usable/100:0;
  const eta=battery?Math.sqrt(battery.roundTrip/100):1;
  const limit=battery?.power??0;
  const inverters=base.inverters.map(v=>({name:v.name,kw:v.power,limit:base.r.acKw,dc:0,ac:0,clipping:0,wire:0}));
  let stored=0;
  const total=empty(),monthly:Ledger[]=[],profile=Array.from({length:24},empty);
  const hours=Array.from({length:24},empty);
  function generate(hour:number,power:number[],days:number){
    const row=hours[hour],buses=inverters.map(()=>({dc:0,loss:0,ac:0}));
    const amps=strings.map(r=>{
      const available=r.indexes.reduce((s,i)=>s+power[i],0);
      // A conservative sensitivity bound for strings with uneven normalized irradiance.
      const kW=options.series?Math.min(available,r.power*Math.min(...r.indexes.map(i=>power[i]*1000/scene.panels[i].watts))):available;
      row.mismatch+=available-kW;
      buses[r.inv].dc+=kW;
      return kW*1000/r.vmp;
    });
    for(const wire of wires){
      const current=wire.strings.reduce((n,i)=>n+amps[i],0);
      buses[wire.inv].loss+=current**2*wire.loop/1000;
    }
    let gross=0;
    for(const [i,b] of buses.entries()){
      if(b.loss>b.dc+1e-9)throw Error('Estimated cable loss exceeds PV power. Check route and conductor inputs.');
      const v=inverters[i],dc=Math.max(0,b.dc-b.loss),output=dc*efficiency/100;
      const ac=Math.min(v.limit,output),clip=output-ac;
      v.dc+=days*dc;v.ac+=days*ac;v.clipping+=days*clip;v.wire+=days*b.loss;
      row.dcWire+=b.loss;row.clipping+=clip;row.conversion+=dc-output;
      b.ac=ac;gross+=ac;
    }
    const capped=Math.min(plant,gross);
    row.plantLimit=gross-capped;
    row.acWire=options.feeder?report.feeder!.lossKw*(capped/report.ac.acKw)**2:0;
    if(gross>0)for(const segment of segments){
      const kw=segment.indices.reduce((n,k)=>n+buses[k].ac,0)*capped/gross;
      row.acWire+=segment.kwLoss*kw*kw;
    }
    row.pv=capped-row.acWire;
    if(row.pv<0)throw Error('Check AC feeder losses.');
    return {ac:row.pv,clipping:row.clipping+row.plantLimit};
  }

  // Repeat each representative day in calendar order. SOC carries across days and months.
  function month(days:number){
    const summary=empty();
    for(let day=0;day<days;day++)for(let h=0;h<24;h++){
      const row=hours[h];
      row.load=options.demand[h];
      row.direct=Math.min(row.pv,row.load);
      const surplus=row.pv-row.direct,deficit=row.load-row.direct;
      row.charge=Math.min(surplus,limit,Math.max(0,capacity-stored)/eta);
      row.discharge=Math.min(deficit,limit,stored*eta);
      stored=Math.max(0,Math.min(capacity,stored+row.charge*eta-row.discharge/eta));
      row.storageLoss=row.charge*(1-eta)+row.discharge*(1/eta-1);
      row.imported=deficit-row.discharge;
      row.exported=Math.min(options.gridLimit??Infinity,surplus-row.charge);
      row.curtailed=surplus-row.charge-row.exported;
      add(summary,row);add(profile[h],row);
    }
    add(total,summary);monthly.push(summary);
    for(let h=0;h<24;h++)hours[h]=empty();
  }
  function result(){
    return {total,monthly,profile,capacity,stored,inverters,findings:report.findings.length,
      limits:report.findings.filter(f=>f.level==='Limit').length};
  }
  return {generate,month,result};
}
