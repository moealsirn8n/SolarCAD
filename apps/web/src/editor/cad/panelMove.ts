import {uid,fixedFrame,type Drawing,type Point,type Panel,type Structure} from '../model';
import {bounds,checkEdit,expand} from './cad';
import {cablePlan} from '../electrical/moveCables';

const shift=(p:Point,by:Point)=>({x:p.x+by.x,y:p.y+by.y});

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

// Movement follows frame locks, while panel selection remains precise for wiring and tilt.
export function movingPanels(d:Drawing,selected:string[]){
  const picked=selectedPanels(d,selected);
  const parents=new Set(picked.map(p=>p.structureId));
  const locked=new Set(d.structures?.filter(s=>s.panelsLocked&&parents.has(s.id)).map(s=>s.id));
  if(!locked.size)return picked;
  const ids=new Set(picked.map(p=>p.id));
  return d.panels.filter(p=>ids.has(p.id)||p.structureId&&locked.has(p.structureId));
}

// Compute memberships once per gesture. All previews and the final edit derive from the same snapshot.
export function preparePanelMove(d:Drawing,selected:string[]){
  const panels=movingPanels(d,selected);
  const ids=new Set(panels.map(p=>p.id));
  if(!ids.size)throw Error('Select panels to move.');
  if(fixedFrame(d,ids))throw Error('Unlock the structure position before moving it.');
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
    return next;
  }
  return {ids,frames,at,finish};
}
