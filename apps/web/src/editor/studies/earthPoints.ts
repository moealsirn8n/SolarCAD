import {middle,world,turn} from '../../../../api/src/drawings/rotation';
import {Vector3} from 'three';
import type {Drawing,Structure,Point} from '../model';
import type {Scene} from '../../../../api/src/drawings/solar';
import {mountBays,mountGeometry,type Member} from './mountGeometry';
import {deckPoint} from './deckPoint';

const clamp=(n:number)=>Math.min(1,Math.max(0,n));
export function setEarthPoint(d:Drawing,s:Structure,p?:Point):Drawing{
  const anchors=d.cableFit?.anchors?.filter(a=>a.structure!==s.id)??[];
  if(p&&s.rotationDeg)p=turn(p,middle(s),-s.rotationDeg);
  if(p)anchors.push({structure:s.id,u:clamp((p.x-s.x)/s.w),v:clamp((p.y-s.y)/s.h)});
  return {...d,cableFit:{...d.cableFit!,anchors}};
}

// Use the same steel geometry as the 3D view. Cache it across pointer frames.
const cache=new WeakMap<Scene,Map<string,Member[]>>();
function steel(d:Drawing,m:Scene){
  const existing=cache.get(m);
  if(existing)return existing;
  const frames=new Map(d.structures?.map(s=>[s.id,s.kind]));
  const bays=mountBays(m,frames),faces=new Map(m.solids.map(f=>[f.id,f]));
  const result=new Map<string,Member[]>();
  for(const panel of m.panels){
    if(!panel.mount)continue;
    const members=result.get(panel.mount)??[];
    for(const part of mountGeometry(panel,frames.get(panel.mount),faces.get(panel.surface??''),bays.get(panel.id))){
      if(part.kind==='rail'||part.kind==='beam')members.push(part);
    }
    result.set(panel.mount,members);
  }
  cache.set(m,result);
  return result;
}

export function earthPoints(d:Drawing,m:Scene,frames:Structure[]){
  const saved=new Map(d.cableFit?.anchors?.map(a=>[a.structure,a]));
  return frames.map(s=>{
    const target=saved.get(s.id);
    const p=world({x:s.x+(target?target.u*s.w:Math.min(10,s.w/2)),y:s.y+(target?target.v*s.h:Math.min(10,s.h/2))},s);
    const point=deckPoint(p,m.solids);
    point.z+=.085;
    // Preserve existing connections until the user moves one.
    if(!target)return point;
    let distance=Infinity;
    const x=p.x/100,y=-p.y/100;
    for(const {a,b} of steel(d,m).get(s.id)??[]){
      const dx=b.x-a.x,dy=b.y-a.y;
      const t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1));
      const q=new Vector3(a.x+dx*t,a.y+dy*t,a.z+(b.z-a.z)*t);
      const gap=(x-q.x)**2+(y-q.y)**2;
      if(gap<distance){distance=gap;point.copy(q);}
    }
    return point;
  });
}
