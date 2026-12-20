import {world,oriented,intersects} from '../../../../api/src/drawings/rotation';
import {SpatialIndex,panelLimit} from '../../../../api/src/drawings/spatial';
import { dimensions, uid, type Device, type Drawing, type Panel, type Point } from '../model';
import { placementIssue } from '../../../../api/src/drawings/geometry';

export type Item = Panel | Device;
export const equipment = (d: Drawing): Item[] => [...d.panels, ...d.inverters];
export const isPanel = (item: Item): item is Panel => 'landscape' in item;
export const size = (item: Item) => isPanel(item) ? dimensions(item) : {w:100,h:96};
export function center(item: Item) {
  const {w,h} = size(item);
  return {x:item.x+w/2, y:item.y+h/2};
}

export function bounds(items: Item[]) {
  const x=Math.min(...items.map(p=>p.x)), y=Math.min(...items.map(p=>p.y));
  return {x,y,w:Math.max(...items.map(p=>p.x+size(p).w))-x,h:Math.max(...items.map(p=>p.y+size(p).h))-y};
}

export function expand(d: Drawing, ids: string[]) {
  const selected=new Set(ids);
  const groups = new Set(d.panels.filter(p=>p.group && selected.has(p.id)).map(p=>p.group));
  const members = d.panels.filter(p=>p.group && groups.has(p.group)).map(p=>p.id);
  return [...new Set([...ids,...members])];
}

export function mergeSelection(previous:string[], hits:string[], add:boolean, toggle:boolean) {
  if(!add&&!toggle)return hits;
  const selected=new Set(previous);
  if(toggle&&hits.every(id=>selected.has(id)))for(const id of hits)selected.delete(id);
  else for(const id of hits)selected.add(id);
  return [...selected];
}

export function boxed(d:Drawing, a:Point, b:Point,directional=false) {
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  return expand(d,equipment(d).filter(item=>{
    const frame=isPanel(item)?frames.get(item.structureId??''):undefined;
    if(directional){
      const {w,h,x,y}=oriented({...item,...size(item)},frame),lo=Math.min(a.y,b.y),hi=Math.max(a.y,b.y);
      return a.x<=b.x?x>=a.x&&y>=lo&&x+w<=b.x&&y+h<=hi:
        x<=a.x&&x+w>=b.x&&y<=hi&&y+h>=lo;
    }
    const {x,y}=world(center(item),frame);
    return x>=Math.min(a.x,b.x) && x<=Math.max(a.x,b.x) && y>=Math.min(a.y,b.y) && y<=Math.max(a.y,b.y);
  }).map(item=>item.id));
}

export function axisSelection(d:Drawing, anchor:Panel, axis:'x'|'y') {
  return expand(d,d.panels.filter(p=>Math.abs(center(p)[axis]-center(anchor)[axis])<=5).map(p=>p.id));
}

export function rotatePanels(d:Drawing, panels:Panel[], direction:1|-1) {
  const box=bounds(panels);
  const cx=box.x+box.w/2, cy=box.y+box.h/2;
  return {...d,panels:d.panels.map(p=>{
    if (!panels.includes(p)) return p;
    const {x,y}=center(p);
    const landscape=!p.landscape;
    const {w,h}=dimensions({...p,landscape});
    return {...p,landscape,x:cx-direction*(y-cy)-w/2,y:cy+direction*(x-cx)-h/2};
  })};
}

export function units(panels:Panel[]) {
  const groups=new Map<string,Panel[]>();
  for (const p of panels) {
    const key=p.group??p.id;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key)!.push(p);
  }
  return [...groups.values()].map(items=>({items,...bounds(items)}));
}

export type Arrangement = 'Align X'|'Align Y'|'Space X'|'Space Y';
export function arrange(d:Drawing, panels:Panel[], action:Arrangement) {
  const axis=action.endsWith('X')?'x':'y';
  const extent=axis==='x'?'w':'h';
  const blocks=units(panels).sort((a,b)=>a[axis]-b[axis]);
  const anchor=blocks[0];
  const last=blocks[blocks.length-1];
  const space=action.startsWith('Space');
  if (blocks.length<(space?3:2)) return d;
  const free=last[axis]+last[extent]-anchor[axis]-blocks.reduce((sum,b)=>sum+b[extent],0);
  if (space && free<0) throw Error('Spread the outer objects farther apart before spacing.');
  let cursor=anchor[axis];
  const offsets=new Map<string,number>();
  for (const block of blocks) {
    const target=space?cursor:anchor[axis]+(anchor[extent]-block[extent])/2;
    for(const p of block.items) offsets.set(p.id,target-block[axis]);
    cursor+=block[extent]+free/(blocks.length-1);
  }
  return {...d,panels:d.panels.map(p=>offsets.has(p.id)?{...p,[axis]:p[axis]+offsets.get(p.id)!}:p)};
}

function overlaps(a:Item,b:Item) {
  const first=size(a), second=size(b);
  return a.x+first.w>b.x+1e-7 && b.x+second.w>a.x+1e-7 &&
    a.y+first.h>b.y+1e-7 && b.y+second.h>a.y+1e-7;
}

export function checkEdit(before:Drawing, after:Drawing) {
  if((after.structures?.length??0)>500 || after.structures?.some(s=>Math.abs(s.x)>10000 || Math.abs(s.y)>10000 || s.w>20000 || s.h>20000))
    throw Error('Keep structures within drawing limits (500 frames, 100 m origin, 200 m span).');
  if(after.strings!==before.strings){
    const invalid=(p:Point)=>!(Math.max(Math.abs(p.x),Math.abs(p.y))<=10000);
    for(const s of after.strings)if(s.positive?.some(invalid)||s.negative?.some(invalid)||s.jumpers?.some(j=>j.points.some(invalid)))
      throw Error('Keep all cable bends within 100 m of the drawing origin.');
  }
  if(after.linework!==before.linework||after.roof!==before.roof){
    for(const path of [...after.linework??[],...after.roof.regions??[]]){
      if(path.points.some(p=>!(Math.max(Math.abs(p.x),Math.abs(p.y))<=10000)))throw Error('Keep geometry within 100 m of the drawing origin.');
    }
  }
  const next=equipment(after);
  const old=equipment(before);
  const byId=new Map(next.map(p=>[p.id,p]));
  if(old.some(p=>p.locked && byId.get(p.id)!==p)) throw Error('Unlock the selection before editing it.');
  if(after.panels.length>panelLimit || after.inverters.length>50) throw Error('Drawing limit reached ('+panelLimit+' modules, 50 inverters).');
  if(next.some(p=>Math.abs(p.x)>10000 || Math.abs(p.y)>10000)) throw Error('Stay within 100 m of the drawing origin.');
  const originals=new Map(before.panels.map(p=>[p.id,p]));
  const previous=new Map(before.structures?.map(s=>[s.id,s]));
  const frames=new Map(after.structures?.map(s=>[s.id,s]));
  const body=(p:Panel,map:typeof frames)=>oriented({...p,...dimensions(p)},map.get(p.structureId??'')??{...p,...dimensions(p)});
  const index=new SpatialIndex(after.panels.map(p=>({...body(p,frames),id:p.id})));
  for(const p of after.panels) {
    const original=originals.get(p.id);
    if(p===original&&previous.get(p.structureId??'')===frames.get(p.structureId??'')) continue;
    const rect=body(p,frames);
    index.some(rect,q=>{
      if(p.id===q.id || !intersects(rect,q)) return false;
      const other=originals.get(q.id);
      if(!original || !other || !intersects(body(original,previous),body(other,previous))) throw Error('Modules would overlap. Move them into free space.');
      return false;
    });
  }
}

// A clipboard holds geometry only. New group IDs keep pasted sets independent.
export function paste(d:Drawing, source:Item[]) {
  const box=bounds(source);
  const gap=d.roof.gap??10;
  const occupied=equipment(d);
  const groups=new Map<string,string>();
  const copies=source.map(p=>{
    const item={...p,id:uid(),locked:false};
    if(isPanel(item)) item.structureId=undefined;
    if(isPanel(item) && item.group) {
      if(!groups.has(item.group)) groups.set(item.group,uid());
      item.group=groups.get(item.group);
    }
    return item;
  });
  let fallback: Item[] | undefined;
  function append(added:Item[]) {
    const drawing={...d,panels:[...d.panels,...added.filter(isPanel)],inverters:[...d.inverters,...added.filter(p=>!isPanel(p))]};
    return {drawing,ids:added.map(p=>p.id)};
  }
  for(let n=1;n<=occupied.length+1;n++) {
    const dx=(box.w+gap)*n, dy=(box.h+gap)*n;
    for(const [x,y] of [[dx,0],[0,dy],[-dx,0],[0,-dy]]) {
      const added=copies.map(p=>({...p,x:p.x+x,y:p.y+y}));
      if(added.some(p=>Math.abs(p.x)>10000 || Math.abs(p.y)>10000 || occupied.some(q=>overlaps(p,q)))) continue;
      fallback??=added;
      if (added.every(p=>!isPanel(p)||!placementIssue(d.roof,{...p,...dimensions(p)}))) return append(added);
    }
    if(fallback && n>=8) break;
  }
  if(fallback)return append(fallback);
  throw Error('No free space for this copy within the drawing limits.');
}
