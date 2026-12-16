import {uid,type Drawing,type Point,type Panel,type Structure} from '../model';
import {bounds,checkEdit,expand} from './cad';
import {cardLead} from '../electrical/inverterCard';
import {terminal} from '../electrical/wiring';

const shift=(p:Point,by:Point)=>({x:p.x+by.x,y:p.y+by.y});

// Preserve custom corners. Where the far terminal stays put, extend the last leg into it.
function bends(points:Point[],by:Point,fixed?:Point){
  const next=points.map(p=>shift(p,by));
  const tail=points.at(-1),end=next.at(-1);
  if(fixed&&tail&&end){
    if(tail.x===fixed.x)end.x=fixed.x;
    if(tail.y===fixed.y)end.y=fixed.y;
  }
  return next;
}

function cablePlan(d:Drawing,ids:Set<string>){
  const byId=new Map(d.panels.map(p=>[p.id,p]));
  const plans=d.strings.map(s=>{
    const ends=(['positive','negative'] as const).flatMap(pole=>{
      const id=s.panels[pole==='positive'?s.panels.length-1:0];
      const points=s[pole];
      return points?.length&&ids.has(id)?[{pole,points,fixed:cardLead(d,s,pole).at(-1)}]:[];
    });
    const links=s.jumpers?.map(j=>{
      const a=ids.has(j.from),b=ids.has(j.to);
      if(!a&&!b)return ()=>j;
      const fixed=a&&b?undefined:terminal(byId.get(a?j.to:j.from)!,a?'negative':'positive');
      return (by:Point)=>({...j,points:a?bends(j.points,by,fixed):bends([...j.points].reverse(),by,fixed).reverse()});
    });
    if(!ends.length&&!links)return ()=>s;
    return (by:Point)=>{
      const next={...s};
      if(links)next.jumpers=links.map(f=>f(by));
      for(const {pole,points,fixed} of ends)next[pole]=bends(points,by,fixed);
      return next;
    };
  });
  return (by:Point)=>plans.map(f=>f(by));
}

function fitted(s:Structure,panels:Panel[]){
  const b=bounds(panels);
  const columns=Math.min(100,new Set(panels.map(p=>p.x)).size);
  return {...s,x:b.x-s.edge,y:b.y-s.edge,w:b.w+2*s.edge,h:b.h+2*s.edge,columns};
}

export function selectedPanels(d:Drawing,selected:string[]){
  const ids=new Set(selected);
  const mounted=d.panels.filter(p=>p.structureId&&ids.has(p.structureId)).map(p=>p.id);
  const all=new Set(expand(d,[...selected,...mounted]));
  return d.panels.filter(p=>all.has(p.id));
}

// Compute memberships once per gesture. All previews and the final edit derive from the same snapshot.
export function preparePanelMove(d:Drawing,selected:string[]){
  const panels=selectedPanels(d,selected);
  const ids=new Set(panels.map(p=>p.id));
  if(!ids.size)throw Error('Select panels to move.');
  if(panels.some(p=>p.locked))throw Error('Unlock the selected panels before moving them.');
  const frames=new Set<string>(),remount=new Map<string,string>();
  const members=new Map<string,Panel[]>();
  for(const p of d.panels)if(p.structureId){
    if(!members.has(p.structureId))members.set(p.structureId,[]);
    members.get(p.structureId)!.push(p);
  }
  const names=new Set(d.structures?.map(s=>s.name));
  const structures=d.structures?.flatMap(s=>{
    const all=members.get(s.id)??[];
    const moving=all.filter(p=>ids.has(p.id));
    if(!moving.length)return [s];
    if(moving.length===all.length){frames.add(s.id);return [s];}
    // Extract the moving supports without changing the fixed panels or their frame identity.
    const id=uid();
    frames.add(id);
    for(const p of moving)remount.set(p.id,id);
    let n=1,name;
    do{
      const suffix=' · split '+n++;
      name=s.name.slice(0,60-suffix.length).trimEnd()+suffix;
    }while(names.has(name));
    names.add(name);
    const copy=fitted({...s,id,name},moving);
    return [fitted(s,all.filter(p=>!ids.has(p.id))),copy];
  });
  if((structures?.length??0)>500)throw Error('Moving part of this frame would exceed 500 structures. Select the entire frame.');
  const cables=cablePlan(d,ids);
  function at(by:Point):Drawing{
    if(!by.x&&!by.y)return d;
    return {...d,structures:structures?.map(s=>frames.has(s.id)?{...s,...shift(s,by)}:s),
      panels:d.panels.map(p=>ids.has(p.id)?{...p,...shift(p,by),structureId:remount.get(p.id)??p.structureId}:p),
      strings:cables(by)};
  }
  function finish(by:Point){
    const next=at(by);
    if(next===d)return d;
    checkEdit(d,next);
    for(const s of next.strings){
      const invalid=(p:Point)=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000;
      if(s.positive?.some(invalid)||s.negative?.some(invalid)||s.jumpers?.some(j=>j.points.some(invalid)))
        throw Error('Keep all cable bends within 100 m of the drawing origin.');
    }
    return next;
  }
  return {ids,at,finish};
}
