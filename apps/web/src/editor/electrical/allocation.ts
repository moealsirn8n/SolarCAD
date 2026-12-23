import type {Circuit,Drawing} from '../model';
import {sizing,optimizerProfile,scheduledVoltage,type Sizing} from '../sizing';

type Row=Sizing['rows'][number];
type Input=Sizing['inverters'][number]['inputs'][number];
export type PlanOptions={inverter?:string;rebalance?:boolean;shade?:Map<string,number>};
type Slot={id:string;input:Input;used:Set<number>;rows:Row[];x:number;y:number};
type Assignment={inverter:string;mppt:number;port:number};
const epsilon=1e-8;

// Backtrack over whole MPPT groups. Do not mutate the source circuit or release
// a reserved port. Equivalent inverters share one branch of the search tree.
export function allocate(d:Drawing,pending:Circuit[],keys:Map<string,string>,options:PlanOptions){
  const report=sizing(d),{r}=report,eq=d.equipment;
  const optimized=optimizerProfile(d).active,dcLimit=scheduledVoltage(d);
  const power=new Map(report.inverters.map(v=>[v.id,v.power]));
  const currents=new Map(report.inverters.map(v=>[v.id,v.inputs.reduce((sum,t)=>sum+t.isc,0)]));
  const maxPower=Math.min(r.maxKw??Infinity,(eq?.maxRatio??Infinity)*r.acKw);
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const slots:Slot[]=report.inverters.flatMap((v,i)=>options.inverter&&options.inverter!==v.id?[]:v.inputs.map(input=>({
    id:v.id,input,used:new Set(input.group.map(t=>t.s.port??1)),rows:input.group.slice(),x:d.inverters[i].x,y:d.inverters[i].y
  })));
  const wanted=new Set(pending.map(s=>s.id)),reasons=new Set<string>();
  const problems=(reason:string)=>{reasons.add(reason);return false;};
  const key=(row:Row)=>keys.get(row.s.panels[0]);
  const uniform=(row:Row,k=key(row))=>row.s.panels.every(id=>keys.get(id)===k);
  const exposure=(row:Row)=>row.s.panels.reduce((v,id)=>v+(options.shade?.get(id)??0),0)/row.n;
  const candidates=report.rows.filter(row=>wanted.has(row.s.id)).map(row=>{
    const a=panels.get(row.s.panels[0])!,b=panels.get(row.s.panels[row.n-1])!;
    const choices=slots.flatMap(slot=>{
      const {input:{limit:l}}=slot;
      if(optimized)return [];
      if(Math.max(row.voc,row.cold??0)>dcLimit+epsilon){problems('scheduled DC device voltage');return [];}
      if(!uniform(row)||row.issues.some(i=>i.level==='Limit')){problems('module ratings, roof orientation or voltage');return [];}
      if(row.n<(eq?.minSeries??1)||row.n>(eq?.maxSeries??500)||row.power>(eq?.seriesKw??Infinity)+epsilon){
        problems('manufacturer string length or power');return [];
      }
      if(Math.max(row.voc,row.cold??0)>(l.maxV??Infinity)+epsilon||
        Math.min(row.vmp,row.hot??Infinity)<(l.minMppt??0)-epsilon||
        Math.max(row.vmp,row.upper??0)>(l.maxMppt??Infinity)+epsilon||row.voc<(eq?.startupV??0)-epsilon){
        problems('voltage window or startup');return [];
      }
      const ports=l.sockets.filter(p=>!slot.used.has(p.port)&&row.imp<=(p.imp??Infinity)+epsilon&&row.isc<=(p.isc??Infinity)+epsilon)
        .sort((x,y)=>(x.imp??Infinity)-(y.imp??Infinity)||(x.isc??Infinity)-(y.isc??Infinity));
      if(!ports.length){problems(slot.used.size===l.ports?'occupied inputs':'physical input current');return [];}
      const distance=Math.hypot(slot.x-a.x,slot.y-a.y)+Math.hypot(slot.x-b.x,slot.y-b.y);
      return [{slot,ports,distance}];
    });
    return {row,choices,shade:exposure(row)};
  });
  if(optimized)problems('vendor optimizer verification required before assigning PV inputs');
  if(!slots.length)problems('no inverter inputs');
  // Pack pairs before singletons, with the least flexible rows first.
  const frequency=new Map<string,number>();
  const kind=(t:Row)=>key(t)+'/'+t.n;
  for(const {row} of candidates)frequency.set(kind(row),(frequency.get(kind(row))??0)+1);
  candidates.sort((a,b)=>a.choices.length-b.choices.length||
    frequency.get(kind(b.row))!-frequency.get(kind(a.row))!||b.row.n-a.row.n||b.shade-a.shade);
  let best=new Map<string,Assignment>(),count=0,visited=0,stopped=false;
  const picks=new Map<string,Assignment>();
  const budget=Math.max(250,Math.floor(90000/Math.max(1,slots.length)));
  const total=candidates.reduce((n,c)=>n+c.row.n,0);
  function search(i:number,connected:number,left:number){
    if(connected>count){best=new Map(picks);count=connected;}
    if(connected+left<=count||i===candidates.length||count===total)return;
    if(++visited>budget){stopped=true;return;}
    const {row,choices,shade}=candidates[i];
    const available=choices.flatMap(({slot,ports,distance})=>{
      const {id,rows,used,input:{limit:l}}=slot;
      const port=ports.find(p=>!used.has(p.port));
      if(!port){problems('occupied inputs');return [];}
      if(rows.some(v=>v.n!==row.n||v.s.combiner||!uniform(v,key(row)))){
        problems('shared MPPT length, module or orientation mismatch');return [];
      }
      if(rows.length>=(eq?.parallelLimit??Infinity)){problems('manufacturer parallel string count');return [];}
      if(rows.reduce((sum,r)=>sum+r.power,row.power)>(eq?.trackerKw??Infinity)+epsilon){problems('MPPT power limit');return [];}
      if(currents.get(id)!+row.isc>(eq?.totalIsc??Infinity)+epsilon){problems('inverter total short-circuit current');return [];}
      if(power.get(id)!+row.power>maxPower+epsilon){problems('inverter PV power or DC/AC limit');return [];}
      if(rows.reduce((n,t)=>n+t.imp,row.imp)>(l.maxImp??Infinity)+epsilon||
        rows.reduce((n,t)=>n+t.isc,row.isc)>(l.maxIsc??Infinity)+epsilon){problems('combined MPPT current');return [];}
      const mismatch=rows.length?Math.max(...rows.map(t=>Math.abs(exposure(t)-shade))):0;
      return [{slot,port:port.port,distance,mismatch}];
    });
    // Reserve unlike trackers for other families. When all remaining strings
    // match, spread them to avoid loading a shared input unnecessarily.
    const pack=candidates.slice(i+1).some(c=>kind(c.row)!==kind(row));
    available.sort((a,b)=>a.mismatch-b.mismatch||
      (pack?-1:1)*(a.slot.rows.length-b.slot.rows.length)||
      a.distance-b.distance||power.get(a.slot.id)!-power.get(b.slot.id)!);
    const seen=new Set<string>();
    for(const {slot,port} of available){
      const {id,rows,used,input}=slot,previous=power.get(id)!;
      const signature=JSON.stringify([previous,input.limit,[...used],rows.map(kind),
        slots.filter(t=>t.id===id).map(t=>[t.input.mppt,t.input.limit,[...t.used],t.rows.map(kind)])]);
      if(seen.has(signature))continue;
      seen.add(signature);
      const amps=currents.get(id)!;
      currents.set(id,amps+row.isc);
      used.add(port);rows.push(row);power.set(id,previous+row.power);
      picks.set(row.s.id,{inverter:id,mppt:input.mppt,port});
      search(i+1,connected+row.n,left-row.n);
      currents.set(id,amps);picks.delete(row.s.id);power.set(id,previous);rows.pop();used.delete(port);
      if(stopped||count===total)return;
    }
    search(i+1,connected,left-row.n);
  }
  search(0,0,total);
  return {count,best,stopped,reasons};
}
