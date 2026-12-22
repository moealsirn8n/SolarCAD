import {moduleAngles} from '../../../../api/src/drawings/inclination';
import {networkError} from '../../../../api/src/drawings/topology';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {panelShapes} from '../cad/levels';
import {adjusted,sizing,thermalKey} from '../sizing';
import type {Circuit,Drawing,Panel} from '../model';
import {newCircuit,snake} from './wiring';

export function balanced(n:number,maximum:number){
  const count=Math.ceil(n/maximum);
  return Array.from({length:count},(_,i)=>Math.floor(n/count)+(i<n%count?1:0));
}

export function propose(d:Drawing,selection:string[]=[],cap=500){
  const existing=new Set(d.strings.flatMap(s=>s.panels));
  const levels=new Map(d.roof.regions?.map(r=>[r.id,r]));
  const groups=new Map<string,Panel[]>(),keys=new Map<string,string>(),labels=new Map<string,string>();
  const report=sizing(d),{r}=report,notes=new Set<string>();
  const strings=d.strings.slice(),changed=new Set<string>();
  const source=(p:Panel)=>p.variant??r;
  for(const {p,level,frame,points} of panelShapes(d)){
    const face=levels.get(level);
    const {tilt,azimuth}=moduleAngles(p,frame??face??{tilt:0,azimuth:((d.roof.loosePanelAzimuth??180)+(p.rotationDeg??0))%360});
    const key=[level,thermalKey(d,p.variant),tilt,tilt?azimuth%360:0].join('|');
    keys.set(p.id,key);
    labels.set(p.id,(face?.name??'Main roof')+' · '+(tilt?tilt+'° / '+azimuth+'°':'Flat'));
    if(existing.has(p.id)||selection.length&&!selection.includes(p.id))continue;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push({...p,x:(points[0].x+points[2].x)/2,y:(points[0].y+points[2].y)/2});
  }
  const trackers=report.inverters.flatMap(v=>v.inputs.map(t=>({...t,id:v.id,name:v.name})));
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
      Math.min(t.maxV??r.maxV,m.systemV??Infinity)/voc,(t.maxMppt??Infinity)/vmp,
      (r.maxKw??Infinity)*1000/m.watts,cap,500)+1e-9));
    const maximum=Math.max(...maxima);
    if(!maximum){notes.add(group.length+' panels cannot fit the voltage or power limits.');continue;}
    const order=snake(group,false);
    for(const size of balanced(order.length,maximum)){
      if(strings.length>=100){notes.add('100-string drawing limit reached. Remaining panels left free.');break;}
      const s=newCircuit(strings,order.splice(0,size));
      strings.push(s);changed.add(s.id);
    }
  }
  // Existing connections (including combiner outputs) reserve their physical sockets.
  const pending=strings.filter(s=>!s.inverter&&s.panels.length&&
    (changed.has(s.id)||!selection.length||s.panels.some(id=>selection.includes(id))));
  const rows=sizing({...d,strings}).rows;
  const same=(s:Circuit,key?:string)=>s.panels.every(id=>keys.get(id)===key);
  if(!d.equipment?.mpptInputs&&pending.length)notes.add('Input counts use tracker profiles or one socket per tracker. Verify against the inverter.');
  if(!d.inverters.length&&pending.length)notes.add('Add an inverter to assign inputs.');
  for(const s of pending.sort((a,b)=>b.panels.length-a.panels.length)){
    const key=keys.get(s.panels[0]),row=rows.find(x=>x.s===s)!;
    const choices=trackers.flatMap(t=>{
      const {limit,id,mppt}=t;
      const inv=rows.filter(q=>q.s.inverter===id),on=inv.filter(q=>q.s.mppt===mppt);
      const used=new Set(on.map(q=>q.s.port??1));
      const port=Array.from({length:limit.ports},(_,i)=>i+1).find(n=>!used.has(n));
      const power=inv.reduce((sum,q)=>sum+q.power,0);
      if(!port||!same(s,key)||on.some(q=>!same(q.s,key)||q.n!==row.n||q.s.combiner)||
        row.issues.some(i=>i.level==='Limit')||
        Math.max(row.voc,row.cold??0)>(limit.maxV??Infinity)+1e-8||
        Math.min(row.vmp,row.hot??Infinity)<(limit.minMppt??0)-1e-8||
        Math.max(row.vmp,row.upper??0)>(limit.maxMppt??Infinity)+1e-8||
        power+row.power>(r.maxKw??Infinity)+1e-8||
        on.reduce((n,q)=>n+q.imp,row.imp)>(limit.maxImp??Infinity)+1e-8||
        on.reduce((n,q)=>n+q.isc,row.isc)>(limit.maxIsc??Infinity)+1e-8)return [];
      return [{inverter:id,mppt,port,load:on.length,power}];
    }).sort((a,b)=>a.load-b.load||a.power-b.power);
    if(!choices.length){notes.add(s.name+' · No compatible free input. Check length, orientation, power and tracker limits.');continue;}
    const {inverter,mppt,port}=choices[0],connected={...s,inverter,mppt,port};
    strings[strings.indexOf(s)]=connected;row.s=connected;changed.add(s.id);
  }
  const next={...d,strings};
  return {next,changed,labels,notes:[...notes],error:networkError(next),review:sizing(next)};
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
