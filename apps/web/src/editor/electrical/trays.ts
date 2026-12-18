import {uid,type CableTray,type Circuit,type Drawing,type Point,type TrayMember} from '../model';
import {cardLead} from './inverterCard';
import {poles,terminal} from './wiring';
import {routeFor} from './cablePaths';

export type RunId=Pick<TrayMember,'stringId'|'pole'|'from'|'to'>;
export type Candidate=RunId&{name:string;path:Point[]};
export const trayKey=(r:RunId)=>r.stringId+'/'+(r.from??r.pole);
export const minimumWidth=(n:number)=>Math.max(60,30*n+20);
export const same=(a?:Point,b?:Point)=>!!a&&!!b&&Math.abs(a.x-b.x)<1e-6&&Math.abs(a.y-b.y)<1e-6;
const horizontal=(a:Point,b:Point)=>Math.abs(b.x-a.x)>=Math.abs(b.y-a.y);
export function trayFor(d:Drawing,run:RunId){
  const key=trayKey(run);
  return d.cableTrays?.find(t=>t.members.some(m=>trayKey(m)===key));
}
export function candidates(d:Drawing){
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const options:Candidate[]=[];
  for(const s of d.strings){
    if(s.inverter)for(const pole of poles){
      const p=panels.get(s.panels[pole==='positive'?s.panels.length-1:0]);
      if(!p?.structureId)continue;
      const path=cardLead(d,s,pole);
      if(path.length>1)options.push({stringId:s.id,pole,path,name:s.name+(pole==='positive'?' · Positive +':' · Negative −')});
    }
    for(let i=1;i<s.panels.length;i++){
      const a=panels.get(s.panels[i-1]),b=panels.get(s.panels[i]);
      if(!a?.structureId||!b?.structureId||a.structureId===b.structureId)continue;
      options.push({stringId:s.id,pole:'positive',from:a.id,to:b.id,path:routeFor(s,a,b,i-1),name:s.name+' · Link '+i});
    }
  }
  return options;
}
export function newTray(d:Drawing,path:Point[],index:number):CableTray{
  const p=path[index],q=path[index+1];
  const a={...p},b={...q};
  if(horizontal(a,b))b.y=a.y;else b.x=a.x;
  const names=new Set(d.cableTrays?.map(t=>t.name));
  let i=1;while(names.has('Tray '+i))i++;
  return {id:uid(),name:'Tray '+i,a,b,widthMm:150,heightMm:60,baseCm:3.2,members:[]};
}
export function lane(t:CableTray,i:number){
  const offset=(i-(t.members.length-1)/2)*3,across=t.a.y===t.b.y;
  const shift=(p:Point)=>({x:p.x+(across?0:offset),y:p.y+(across?offset:0)});
  const ends=[shift(t.a),shift(t.b)];
  return t.members[i].reverse?ends.reverse():ends;
}
function interior(s:Circuit,m:RunId){
  return m.from?s.jumpers?.find(j=>j.from===m.from&&j.to===m.to)?.points:s[m.pole];
}
function write(s:Circuit,m:TrayMember,points:Point[]):Circuit{
  if(points.length>(m.from?32:64))throw Error(s.name+' needs fewer bends before joining this tray.');
  if(points.some(p=>!Number.isFinite(p.x+p.y)||Math.max(Math.abs(p.x),Math.abs(p.y))>10000))
    throw Error('Keep the tray and all bends within 100 m of the origin.');
  if(!m.from)return {...s,[m.pole]:points};
  const jumpers=[...s.jumpers?.filter(j=>j.from!==m.from)??[],{from:m.from,to:m.to!,points}];
  return {...s,jumpers};
}

// Choose the section requiring the shortest pair of approaches, in either direction.
function attach(t:CableTray,r:Candidate,selected?:number){
  const dist=(a:Point,b:Point)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  let best=Infinity,index=0,reverse=false;
  for(let i=0;i<r.path.length-1;i++){
    if(selected!==undefined&&selected!==i)continue;
    const a=r.path[i],b=r.path[i+1];
    const direct=dist(a,t.a)+dist(b,t.b),back=dist(a,t.b)+dist(b,t.a);
    const score=Math.min(direct,back)+(horizontal(a,b)===horizontal(t.a,t.b)?0:100);
    if(score<best){best=score;index=i;reverse=back<direct;}
  }
  const before=r.path.slice(1,Math.max(1,index)),after=r.path.slice(index+2,-1);
  const member:TrayMember={stringId:r.stringId,pole:r.pole,from:r.from,to:r.to,reverse,at:before.length+1};
  return {member,before,after};
}

export function setTray(d:Drawing,t:CableTray,selection?:Candidate[],anchor?:{key:string;index:number;path:Point[]}):Drawing{
  const current=d.cableTrays?.find(v=>v.id===t.id);
  if(!(t.heightMm>=40&&t.heightMm<=1000&&t.baseCm>=0&&t.baseCm<=1000))
    throw Error('Use a tray height of 40–1000 mm and a base height of 0–1000 cm.');
  if(!current&&(d.cableTrays?.length??0)>=100)throw Error('Use up to 100 shared trays.');
  if(Math.hypot(t.b.x-t.a.x,t.b.y-t.a.y)<1||t.a.x!==t.b.x&&t.a.y!==t.b.y)
    throw Error('Choose a horizontal or vertical section at least 1 cm long.');
  if([t.a,t.b].some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000))throw Error('Keep trays within 100 m of the origin.');
  const additions=new Map<string,ReturnType<typeof attach>>();
  if(selection){
    const keys=new Set(selection.map(trayKey));
    const members=t.members.filter(m=>keys.has(trayKey(m)));
    for(const r of selection){
      const key=trayKey(r),owner=trayFor(d,r);
      if(owner&&owner.id!==t.id)throw Error(r.name+' already belongs to '+owner.name+'.');
      if(owner)continue;
      const link=key===anchor?.key?attach(t,{...r,path:anchor.path},anchor.index):attach(t,r);
      members.push(link.member);additions.set(key,link);
    }
    t={...t,members};
  }
  if(!t.members.length||t.members.length>32)throw Error('Select 1–32 cables.');
  const min=minimumWidth(t.members.length);
  if(!(t.widthMm>=min&&t.widthMm<=2000))throw Error('Use a width of at least '+min+' mm for these cables.');
  const strings=new Map(d.strings.map(s=>[s.id,s]));
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  for(const [i,m] of t.members.entries()){
    const s=strings.get(m.stringId)!;
    const add=additions.get(trayKey(m)),old=interior(s,m)??[];
    const before=add?.before??old.slice(0,m.at-1),after=add?.after??old.slice(m.at+3);
    const ends=m.from?[terminal(panels.get(m.from)!,'positive'),terminal(panels.get(m.to!)!,'negative')]:cardLead(d,s,m.pole);
    if(!ends.length)throw Error('Check the inverter connection first.');
    const [a,b]=lane(t,i);
    const elbow=(q:Point,p:Point)=>t.a.y===t.b.y?{x:q.x,y:p.y}:{x:p.x,y:q.y};
    const points=[...before,elbow(a,before.at(-1)??ends[0]),a,b,elbow(b,after[0]??ends.at(-1)!),...after];
    strings.set(m.stringId,write(s,m,points));
  }
  return {...d,strings:d.strings.map(s=>strings.get(s.id)!),
    cableTrays:current?d.cableTrays!.map(v=>v.id===t.id?t:v):[...d.cableTrays??[],t]};
}
export function moveTray(d:Drawing,t:CableTray,delta:Point){
  if(!delta.x&&!delta.y)return d;
  const shift=(p:Point)=>({x:p.x+delta.x,y:p.y+delta.y});
  return setTray(d,{...t,a:shift(t.a),b:shift(t.b)});
}

// Removing or rewiring equipment must not leave dangling tray references.
export function reconcileTrays(previous:Drawing,d:Drawing){
  if(!d.cableTrays?.length||d.cableTrays!==previous.cableTrays||
    d.strings===previous.strings&&d.panels===previous.panels&&d.inverters===previous.inverters)return d;
  const eligible=new Set(candidates(d).map(trayKey)),strings=new Map(d.strings.map(s=>[s.id,s]));
  const moved=d.panels!==previous.panels||d.inverters!==previous.inverters;
  let next=d;
  for(const t of d.cableTrays){
    const members=t.members.filter((m,i)=>{
      const s=strings.get(m.stringId),bends=s&&interior(s,m);
      if(!eligible.has(trayKey(m))||!bends||m.at+2>=bends.length)return false;
      const [a,b]=lane(t,i);
      return moved||same(bends[m.at],a)&&same(bends[m.at+1],b);
    });
    if(!members.length)next={...next,cableTrays:next.cableTrays!.filter(v=>v.id!==t.id)};
    else if(moved||members.length!==t.members.length)next=setTray(next,{...t,members});
  }
  return next;
}
