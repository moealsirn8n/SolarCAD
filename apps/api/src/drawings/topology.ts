import type {Engineering} from './engineering-schema';
export type {Engineering};
export type Connection={id:string;inverter:string|null;mppt:number;port?:number;combiner?:{id:string;input:number}};
export type Network={inverters:{id:string}[];strings:Connection[];equipment?:{trackers:number;mpptInputs?:number[]};engineering?:Engineering};
export const newEngineering=():Engineering=>({schema:1,revision:1,trackers:[],combiners:[],equipment:[],conductors:[],routes:[]});
export function target(s:Connection){
  return s.inverter+'/'+s.mppt+((s.port??1)===1?'':'/'+s.port);
}
export function feedId(s:Connection){
  return s.combiner?s.id+'/'+s.combiner.id+'/'+s.combiner.input:s.id+'/'+target(s);
}
export function outputId(s:Connection,e?:Engineering){
  if(!s.combiner||!s.inverter)return;
  const b=e?.combiners.find(c=>c.id===s.combiner!.id);
  if(b)return b.id+'/'+(b.mode==='Combined'?'bus':s.combiner.input)+'/'+target(s);
}
export const acFeed=(board:string,inverter:string)=>'ac/'+board+'/'+inverter;
export const earthFeed=(board:string,inverter:string)=>'ac/pe/'+board+'/'+inverter;
export function cabinetFeeds(d:Network){
  const ids=new Set<string>();
  for(const b of d.engineering?.boards??[]){
    if(b.upstream){ids.add(acFeed(b.id,b.upstream));ids.add(earthFeed(b.id,b.upstream));}
    for(const a of b.inlets){
      ids.add(acFeed(b.id,a.inverter));
      if(b.role==='Solar DB')ids.add(earthFeed(b.id,a.inverter));
    }
  }
  for(const s of d.strings)if(s.combiner&&d.engineering?.combiners.find(b=>b.id===s.combiner?.id)?.position){
    const id=outputId(s,d.engineering);
    if(id)ids.add(id);
  }
  return ids;
}
export function feeds(d:Network){
  const ids=new Set<string>();
  for(const s of d.strings)if(s.inverter){
    ids.add(feedId(s));
    const out=outputId(s,d.engineering);
    if(out)ids.add(out);
  }
  return ids;
}
// Older snapshots stored counts on per-device profiles. New revisions pin the physical sockets to the inverter.
// Preserve the two-channel reference layout on old, unprofiled drafts only.
export function trackerCount(d:Pick<Network,'equipment'|'engineering'>){
  return d.equipment?.trackers&&('inverter' in d.equipment&&d.equipment.inverter||!d.engineering?.trackerCount)
    ?d.equipment.trackers:d.engineering?.trackerCount??2;
}
export function inputCount(d:Pick<Network,'equipment'|'engineering'>,inverter:string|null,mppt:number){
  return d.equipment?.mpptInputs?.[mppt-1]??d.engineering?.trackers.find(t=>t.inverter===inverter&&t.mppt===mppt)?.ports??1;
}
export function networkError(d:Network){
  const e=d.engineering,hosts=new Set(d.inverters.map(i=>i.id)),n=trackerCount(d);
  const slots=new Set<string>(),inputs=new Set<string>(),outputs=new Map<string,string>(),used=new Map<string,string>();
  const ac=new Set<string>();
  const linked=e?.boards?.flatMap(b=>b.upstream?[b.upstream]:[])??[];
  if(new Set(linked).size!==linked.length)return 'That board already has an outgoing feeder.';
  for(const b of e?.boards??[]){
    const wanted=b.role==='Meter DB'?'Solar DB':b.role==='Main DB'?'Meter DB':undefined;
    if(wanted&&b.inlets.length)return 'Connect inverter outputs to a Solar DB.';
    if(b.upstream&&(!wanted||!e?.boards?.some(v=>v.id===b.upstream&&v.role===wanted)))return 'Choose a valid upstream board.';
    if(b.solarBreaker&&b.role!=='Solar DB'&&b.role!=='Main DB')return 'Solar breakers belong on Solar DB or Main DB.';
    const ways=new Set<number>();
    for(const a of b.inlets){
      if(!hosts.has(a.inverter))return 'Choose an existing inverter for each AC circuit.';
      if(ac.has(a.inverter))return 'The inverter AC output is already assigned. Disconnect it first.';
      if(a.way>b.ways||a.way<1||ways.has(a.way))return 'Choose a separate available way for each inverter.';
      ac.add(a.inverter);ways.add(a.way);
    }
  }
  if(e?.thermal&&new Set(e.thermal.map(t=>t.model)).size!==e.thermal.length)return 'Duplicate temperature coefficient source.';
  if(e?.runs?.length){
    const valid=cabinetFeeds(d);
    if(new Set(e.runs.map(r=>r.feed)).size!==e.runs.length||e.runs.some(r=>!valid.has(r.feed)))
      return 'Unknown or duplicate cabinet cable route.';
  }
  for(const t of e?.trackers??[]){
    const slot=t.inverter+'/'+t.mppt;
    if(slots.has(slot)||!hosts.has(t.inverter)||t.mppt>n)return 'Invalid or duplicate MPPT profile.';
    slots.add(slot);
    if([t.inputImp,t.inputIsc].some(a=>a&&a.length!==1&&a.length!==inputCount(d,t.inverter,t.mppt)))return 'Enter a common rating or one rating for each physical input.';
    if(t.minMppt&&t.maxMppt&&t.minMppt>=t.maxMppt)return 'Minimum MPPT voltage must be below the maximum.';
  }
  for(const s of d.strings){
    if(s.mppt>n)return 'Tracker unavailable.';
    if(!s.inverter){
      if(s.combiner||s.port)return 'Choose an inverter before assigning a port.';
      continue;
    }
    if(!hosts.has(s.inverter)||(s.port??1)>inputCount(d,s.inverter,s.mppt))return 'Input unavailable. Reassign affected strings first.';
    const box=e?.combiners.find(c=>c.id===s.combiner?.id);
    if(s.combiner){
      if(!box||s.combiner.input>box.inputs)return 'Combiner input unavailable. Disconnect affected strings first.';
      const input=box.id+'/'+s.combiner.input;
      if(inputs.has(input))return 'That combiner input is occupied.';
      inputs.add(input);
      const key=box.mode==='Combined'?target(s):s.inverter;
      if(outputs.has(box.id)&&outputs.get(box.id)!==key)return box.mode==='Combined'?'Combined inputs must share one inverter, MPPT and port.':'Separate outputs must use the same inverter.';
      outputs.set(box.id,key);
    }
    const occupant=box?.mode==='Combined'?box.id:s.id;
    if(used.has(target(s))&&used.get(target(s))!==occupant)return 'That MPPT input is occupied. Choose a free port.';
    used.set(target(s),occupant);
  }
  if(e?.installation?.branches?.some(b=>b.override&&!e.conductors.some(c=>c.id===b.override)))return 'Clear the AC branch override before deleting this conductor.';
  if(e?.feeder&&!e.conductors.some(c=>c.id===e.feeder!.conductor))return 'Change or remove the AC feeder before deleting this conductor.';
  const edges=feeds(d);
  if(e&&(new Set(e.routes.map(r=>r.feed)).size!==e.routes.length||
    e.routes.some(r=>!edges.has(r.feed)||r.override&&!e.conductors.some(c=>c.id===r.override))))return 'Invalid cable route or conductor override.';
  return '';
}
// Keep engineering references valid when the user deletes or rewires objects from the canvas.
export function pruneNetwork<T extends Network>(doc:T):T {
  const strings=doc.strings.map(s=>s.inverter?s:{...s,port:undefined,combiner:undefined});
  const e=doc.engineering;
  if(!e)return doc;
  const edges=feeds(doc);
  const boards=e.boards?.map(b=>({...b,upstream:e.boards?.some(v=>v.id===b.upstream)?b.upstream:undefined,inlets:b.inlets.filter(a=>doc.inverters.some(v=>v.id===a.inverter))}));
  const valid=cabinetFeeds({...doc,strings,engineering:{...e,boards}});
  const i=e.installation;
  const installation=i&&{...i,branches:i.branches?.filter(b=>valid.has(b.feed)),
    earth:i.earth?.filter(b=>valid.has(b.feed)||edges.has(b.feed)),
    devices:i.devices?.filter(a=>e.equipment.some(b=>b.id===a.id)),
    assemblies:i.assemblies?.filter(a=>boards?.some(b=>b.id===a.id))};
  return {...doc,strings,engineering:{...e,installation,boards,runs:e.runs?.filter(r=>valid.has(r.feed)),
    routes:e.routes.filter(r=>edges.has(r.feed)),
    trackers:e.trackers.filter(t=>doc.inverters.some(v=>v.id===t.inverter)&&t.mppt<=trackerCount(doc))}};
}
