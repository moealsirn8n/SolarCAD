import {buildScene,dot,rad,type Module3D,type Scene} from '../../../../api/src/drawings/solar';
import {minMountHeight,maxMountHeight,mountHeight} from '../../../../api/src/drawings/mounting';
import type {Drawing,Structure} from '../model';
import {mountBays,mountGeometry} from './mountGeometry';

// Measure the vertical steel members rendered in 3D, not panel corners.
export function measurePosts(model:Scene,panels:Module3D[],kinds:Map<string,string>,bays=mountBays(model,kinds)){
  const surfaces=new Map(model.solids.map(s=>[s.id,s]));
  let low=Infinity,high=-Infinity,first=Infinity,last=-Infinity,count=0,rails=0;
  for(const p of panels){
    const a=(p.azimuth+model.north)*rad,t=p.tilt*rad;
    const along={x:Math.sin(a)*Math.cos(t),y:Math.cos(a)*Math.cos(t),z:-Math.sin(t)};
    for(const m of mountGeometry(p,kinds.get(p.mount??''),surfaces.get(p.surface??''),bays.get(p.id))){
      if(m.kind==='rail')rails++;
      if(m.kind!=='post')continue;
      const cm=(m.b.z-m.a.z)*100;
      const distance=dot(m.b,along)*100;
      first=Math.min(first,distance);last=Math.max(last,distance);
      low=Math.min(low,cm);high=Math.max(high,cm);count++;
    }
  }
  return {low,high,count,rails,span:last-first};
}

export function setColumnHeights(d:Drawing,s:Structure,posts:ReturnType<typeof measurePosts>,low:number,high:number){
  if(!s.plane||!posts.count||!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<low)
    throw Error('Enter a positive short column and an equal or taller long column.');
  if(d.roof.regions?.some(r=>r.kind==='Roof face'))throw Error('Use low-edge height on a sloped roof.');
  const rise=high-low;
  if(posts.span<.01||rise>posts.span+1e-7)throw Error('Height difference exceeds the distance along the structure.');
  const tilt=Math.asin(Math.min(1,rise/posts.span))/rad;
  const current=mountHeight(s.kind,s.clearanceCm);
  const make=(clearanceCm:number)=>({...d,structures:d.structures?.map(f=>f.id===s.id?{...s,tilt,clearanceCm}:f)});
  // The rail depth is reduced for very low clearances. Solve with the same
  // geometry used by the renderer so the entered column lengths remain exact.
  const panels=d.panels.filter(p=>p.structureId===s.id);
  const heights=(cm:number)=>{
    const scene=buildScene({...make(cm),panels,strings:[],inverters:[]});
    return measurePosts(scene,scene.panels,new Map([[s.id,s.kind]]));
  };
  let cm=current;
  for(let i=0;i<10;i++){
    const measured=heights(cm);
    if(Math.max(Math.abs(measured.low-low),Math.abs(measured.high-high))<.001)
      return make(+cm.toFixed(6));
    const next=Math.max(minMountHeight,Math.min(maxMountHeight,cm+low-measured.low));
    if(next===cm)break;
    cm=next;
  }
  throw Error('Those lengths put the panel edge outside the '+minMountHeight+'–'+maxMountHeight+' cm height range.');
}
