import {buildScene,dot,rad,roofAt,type V,type Module3D,type Scene} from '../../../../api/src/drawings/solar';
import {minMountHeight,maxMountHeight,mountHeight} from '../../../../api/src/drawings/mounting';
import type {Drawing,Panel,Structure} from '../model';
import {mountBays,mountGeometry} from './mountGeometry';

// Measure the vertical steel members rendered in 3D, not panel corners.
export function measurePosts(model:Scene,panels:Module3D[],kinds:Map<string,string>,bays=mountBays(model,kinds)){
  const surfaces=new Map(model.solids.map(s=>[s.id,s]));
  let front:V|undefined,back:V|undefined,base:number|undefined,issue='';
  let low=Infinity,high=-Infinity,first=Infinity,last=-Infinity,count=0,rails=0;
  for(const p of panels){
    const a=(p.azimuth+model.north)*rad,t=p.tilt*rad;
    const along={x:Math.sin(a)*Math.cos(t),y:Math.cos(a)*Math.cos(t),z:-Math.sin(t)};
    for(const m of mountGeometry(p,kinds.get(p.mount??''),surfaces.get(p.surface??''),bays.get(p.id))){
      if(m.kind==='rail')rails++;
      if(m.kind!=='post')continue;
      const cm=(m.b.z-m.a.z)*100;
      const distance=dot(m.b,along)*100;
      const support=roofAt(model.solids,m.a);
      if(support.face?.tilt)issue='Use low-edge height on a sloped roof.';
      else if(base!==undefined&&Math.abs(base-support.z)>.0001||Math.abs(support.z-m.a.z)>.0001)
        issue='Check the roof boundary. Keep each frame on one level.';
      base=support.z;
      if(distance>last)front=m.b;
      if(distance<first)back=m.b;
      first=Math.min(first,distance);last=Math.max(last,distance);
      low=Math.min(low,cm);high=Math.max(high,cm);count++;
    }
  }
  return {low,high,count,rails,span:last-first,front,back,issue};
}

export type FramePosts={frame:Structure;posts:ReturnType<typeof measurePosts>};

function groupMembers<T>(items:T[],mount:(item:T)=>string|undefined){
  const groups=new Map<string,T[]>();
  for(const item of items){
    const id=mount(item);
    if(!id)continue;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(item);
  }
  return groups;
}

// Measure each complete support span separately, including unselected rows of a
// partially selected frame. Gaps between frames never enter the tilt calculation.
export function measureFramePosts(model:Scene,frames:Structure[],bays?:ReturnType<typeof mountBays>):FramePosts[]{
  const members=groupMembers(model.panels,p=>p.mount);
  const kinds=new Map(frames.map(s=>[s.id,s.kind]));
  const layout=bays??mountBays(model,kinds);
  return frames.map(frame=>({frame,posts:measurePosts(model,members.get(frame.id)??[],kinds,layout)}));
}

export function setColumnHeights(d:Drawing,frame:Structure,posts:FramePosts['posts'],low:number,high:number){
  return setFrameColumnHeights(d,[{frame,posts}],low,high);
}

export function setFrameColumnHeights(d:Drawing,targets:FramePosts[],low:number,high:number):Drawing{
  const members=groupMembers(d.panels,p=>p.structureId);
  const changes=new Map<string,Structure>();
  for(const {frame,posts} of targets){
    try{
      const panels=members.get(frame.id)??[];
      if(panels.some(p=>p.locked))throw Error('Unlock the panels first.');
      changes.set(frame.id,solveColumns(d,frame,panels,posts,low,high));
    }catch(err){
      if(targets.length===1)throw err;
      throw Error(frame.name+' · '+(err as Error).message+' No frames changed.');
    }
  }
  return {...d,structures:d.structures?.map(s=>changes.get(s.id)??s)};
}

function solveColumns(d:Drawing,s:Structure,panels:Panel[],posts:FramePosts['posts'],low:number,high:number){
  if(!s.plane||!posts.count||!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<low)
    throw Error('Enter a positive short column and an equal or taller long column.');
  if(posts.issue)throw Error(posts.issue);
  const rise=high-low;
  if(posts.span<.01||rise>posts.span+1e-7)throw Error('Height difference exceeds the distance along the structure.');
  const tilt=Math.asin(Math.min(1,rise/posts.span))/rad;
  const current=mountHeight(s.kind,s.clearanceCm);
  const make=(clearanceCm:number)=>({...s,tilt,clearanceCm});
  // The rail depth is reduced for very low clearances. Solve with the same
  // geometry used by the renderer so the entered column lengths remain exact.
  const heights=(cm:number)=>{
    const scene=buildScene({...d,structures:[make(cm)],panels,strings:[],inverters:[]});
    const result=measurePosts(scene,scene.panels,new Map([[s.id,s.kind]]));
    if(result.issue)throw Error(result.issue);
    if(result.count!==posts.count)throw Error('The support layout changed. Check the frame and roof edges.');
    return result;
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

export function columnSides(d:Drawing,frame:Structure){
  const edge=frame.postLayout?.front;
  const angle=frame.azimuth+(frame.plane==='back'?180:0)+(d.roof.north??0)-(frame.rotationDeg??0);
  const reversed=edge?Math.cos((angle-90*['top','right','bottom','left'].indexOf(edge))*rad)<-1e-6:frame.plane==='back';
  return reversed?['Back','Front']:['Front','Back'];
}
