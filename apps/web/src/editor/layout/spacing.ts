import {localRoof,intersects,middle,oriented,turn,world} from '../../../../api/src/drawings/rotation';
import {placementIssue,supportFace,crossesLevel} from '../../../../api/src/drawings/geometry';
import {checkEdit} from '../cad/cad';
import {roofBox} from '../cad/roofGeometry';
import {dimensions,prepareObjectMove,type Drawing,type Point,type Structure} from '../model';

export const sides=['Left','Right','Top','Bottom'] as const;
type Side=typeof sides[number];
export type Gap={side:Side;distance:number;from:Point;to:Point;target:string;name:string;frame:boolean};
export const mm=(cm:number)=>Number((cm*10).toFixed(2));
const epsilon=1e-6;

export function chosenFrames(d:Drawing,ids:string[]){
  const selected=new Set(ids);
  const parents=new Set(d.panels.filter(p=>selected.has(p.id)).map(p=>p.structureId));
  const explicit=d.structures?.filter(s=>selected.has(s.id)).sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id))??[];
  if(explicit.length)return explicit;
  return d.structures?.filter(s=>parents.has(s.id))??[];
}

// Clip each wall segment to the side's perpendicular span. The smallest
// positive horizontal/vertical gap is the limiting distance for that move.
export function measureGaps(d:Drawing,s:Structure,featuresOnly=false):Gap[]{
  const angle=s.rotationDeg??0;
  if(angle){
    const structures=d.structures?.map(f=>{
      const c=turn(middle(f),middle(s),-angle);
      return {...f,x:c.x-f.w/2,y:c.y-f.h/2,rotationDeg:(f.rotationDeg??0)-angle};
    });
    return measureGaps({...d,structures,roof:localRoof(d.roof,s)},{...s,rotationDeg:0},featuresOnly)
      .map(g=>({...g,from:world(g.from,s),to:world(g.to,s)}));
  }
  const level=supportFace(d.roof,middle(s));
  const walls=[...featuresOnly?[]:[level??{id:'roof',name:'Roof edge',points:roofBox(d.roof).points}],
    ...d.roof.regions?.filter(r=>r.kind==='Parapet'&&(!r.wallSupport||r.wallSupport===(level?.id??'deck'))||r.kind==='Obstacle'||
      !featuresOnly&&r.kind==='Roof face'&&!r.detached&&r.height>(level?.height??0))??[]];
  const corners=(f:Structure)=>[{x:f.x,y:f.y},{x:f.x+f.w,y:f.y},{x:f.x+f.w,y:f.y+f.h},{x:f.x,y:f.y+f.h}].map(p=>world(p,f));
  const source=corners(s);
  const result:Gap[]=[];
  for(const side of sides){
    const horizontal=side==='Left'||side==='Right';
    const [u,v]=horizontal?['x','y'] as const:['y','x'] as const;
    const sign=side==='Left'||side==='Top'?-1:1;
    const edge=s[u]+(sign===1?(horizontal?s.w:s.h):0);
    const lo=s[v],hi=lo+(horizontal?s.h:s.w);
    const position=(a:number,b:number)=>horizontal?{x:a,y:b}:{x:b,y:a};
    let wall:Gap|undefined,neighbor:Gap|undefined;
    function consider(a:number,b:number,id:string,name:string,frame:boolean){
      const dist=(a-edge)*sign;
      if(dist< -epsilon)return;
      const old=frame?neighbor:wall;
      if(old&&dist>=old.distance-epsilon)return;
      const gap={side,distance:Math.max(0,dist),from:position(edge,b),to:position(a,b),target:id,name,frame};
      if(frame)neighbor=gap;else wall=gap;
    }
    // Axis clearance between rotated outlines changes linearly between vertices.
    function angled(points:Point[],id:string,name:string,frame:boolean){
      const cuts=(path:Point[],level:number)=>path.flatMap((p,i)=>{
        const q=path[(i+1)%path.length];
        if(level<Math.min(p[v],q[v])-epsilon||level>Math.max(p[v],q[v])+epsilon)return [];
        return Math.abs(q[v]-p[v])<epsilon?[p[u],q[u]]:[p[u]+(level-p[v])*(q[u]-p[u])/(q[v]-p[v])];
      });
      for(const point of [...source,...points]){
        const t=point[v],span=cuts(source,t);
        if(!span.length)continue;
        const start=sign>0?Math.max(...span):Math.min(...span);
        for(const end of cuts(points,t)){
          const distance=(end-start)*sign,prior=frame?neighbor:wall;
          if(distance< -epsilon||prior&&distance>=prior.distance-epsilon)continue;
          const gap={side,distance:Math.max(0,distance),from:position(start,t),to:position(end,t),target:id,name,frame};
          if(frame)neighbor=gap;else wall=gap;
        }
      }
    }
    if(s.rotationDeg)for(const w of walls)angled(w.points,w.id,w.name,false);
    else for(const w of walls)w.points.forEach((a,i)=>{
      const b=w.points[(i+1)%w.points.length],length=b[v]-a[v];
      const left=Math.max(lo,Math.min(a[v],b[v])),right=Math.min(hi,Math.max(a[v],b[v]));
      if(left>right||Math.abs(length)<epsilon)return;
      const at=(t:number)=>a[u]+(b[u]-a[u])*(t-a[v])/length;
      if(Math.abs(a[u]-b[u])<epsilon){
        if(right-left>epsilon)consider(a[u],left+(right-left)*(side==='Top'?.73:.5),w.id,w.name,false);
      }else{
        consider(at(left),left,w.id,w.name,false);
        consider(at(right),right,w.id,w.name,false);
      }
    });
    for(const f of d.structures??[]){
      if(f.id===s.id||supportFace(d.roof,middle(f))?.id!==level?.id)continue;
      if(f.rotationDeg||s.rotationDeg){angled(corners(f),f.id,f.name,true);continue;}
      const left=Math.max(lo,f[v]),right=Math.min(hi,f[v]+(horizontal?f.h:f.w));
      if(right-left<=epsilon)continue;
      consider(f[u]+(sign===-1?(horizontal?f.w:f.h):0),(left+right)/2,f.id,f.name,true);
    }
    if(neighbor&&(!wall||neighbor.distance<wall.distance))result.push(neighbor);
    if(wall)result.push(wall);
  }
  return result;
}

function relocate(d:Drawing,positions:Map<string,Point>){
  let next=d;
  for(const s of d.structures??[]){
    const p=positions.get(s.id);
    if(!p)continue;
    const delta={x:+(p.x-s.x).toFixed(7),y:+(p.y-s.y).toFixed(7)};
    if(s.positionLocked&&(delta.x||delta.y))throw Error('Unlock the structure position before moving it.');
    if(delta.x||delta.y)next=prepareObjectMove(next,[s.id],false).at(delta);
  }
  if(next===d)return d;
  checkEdit(d,next);
  checkFramePlacement(next,new Set(positions.keys()));
  return next;
}

export function checkFramePlacement(next:Drawing,ids:Set<string>){
  const roof={...next.roof,setback:0,exclusions:[],regions:next.roof.regions?.filter(r=>r.kind==='Parapet')};
  for(const s of next.structures??[])if(ids.has(s.id)){
    if(crossesLevel(localRoof(next.roof,s),s))throw Error('Keep the whole frame on one roof level.');
    const wall=placementIssue(localRoof(roof,s),s);
    if(wall)throw Error('Keep the frame inside the roof and clear of parapets.');
    for(const f of next.structures??[])if(s!==f&&intersects(oriented(s,s),oriented(f,f)))throw Error('The structures would overlap. Choose a different gap.');
  }
  const roofs=new Map(next.structures?.filter(s=>ids.has(s.id)).map(s=>[s.id,localRoof(next.roof,s)]));
  for(const p of next.panels)if(p.structureId&&ids.has(p.structureId)){
    const issue=placementIssue(roofs.get(p.structureId)??next.roof,{...p,...dimensions(p)});
    if(issue)throw Error(issue==='boundary'?'The panels would cross the roof setback.':'A panel would enter a restricted area.');
  }
}

export function setGap(d:Drawing,s:Structure,gap:Gap,value:number){
  if(!Number.isFinite(value)||value<0)throw Error('Enter a non-negative distance.');
  const by=(value-gap.distance)*(gap.side==='Left'||gap.side==='Top'?1:-1);
  const horizontal=gap.side==='Left'||gap.side==='Right';
  const delta=turn({x:horizontal?by:0,y:horizontal?0:by},{x:0,y:0},s.rotationDeg??0);
  const next=relocate(d,new Map([[s.id,{x:s.x+delta.x,y:s.y+delta.y}]]));
  const updated=next.structures!.find(f=>f.id===s.id)!;
  const measured=measureGaps(next,updated).find(g=>g.side===gap.side&&g.target===gap.target);
  if(!measured||Math.abs(measured.distance-value)>.001)throw Error('Another edge prevents that distance.');
  return next;
}

export function distributeFrames(d:Drawing,frames:Structure[],axis:'x'|'y'){
  if(frames.length<3)throw Error('Select at least three structures.');
  const size=axis==='x'?'w':'h';
  const sorted=[...frames].sort((a,b)=>a[axis]-b[axis]);
  const first=sorted[0],last=sorted.at(-1)!;
  const free=last[axis]+last[size]-first[axis]-sorted.reduce((sum,s)=>sum+s[size],0);
  if(free< -epsilon)throw Error('Move the outer structures apart to allow equal gaps.');
  const gap=Math.max(0,free)/(sorted.length-1);
  const positions=new Map<string,Point>();
  let at=first[axis]+first[size]+gap;
  for(const s of sorted.slice(1,-1)){
    positions.set(s.id,{x:s.x,y:s.y,[axis]:at});
    at+=s[size]+gap;
  }
  return relocate(d,positions);
}

export function alignFrames(d:Drawing,anchor:Structure,others:Structure[],axis:'row'|'column',align:number,gap?:number){
  if(gap!==undefined&&(!Number.isFinite(gap)||gap<0))throw Error('Enter a non-negative gap.');
  const row=axis==='row',u=row?'x':'y',v=row?'y':'x',w=row?'w':'h',h=row?'h':'w';
  const target=anchor[v]+align*anchor[h];
  const positions=new Map<string,Point>();
  const center=(s:Structure)=>s[u]+s[w]/2;
  for(const dir of [-1,1]){
    let edge=anchor[u]+(dir>0?anchor[w]:0);
    const frames=others.filter(s=>s.id!==anchor.id&&(center(s)<center(anchor)?-1:1)===dir);
    for(const f of frames.sort((a,b)=>dir*(center(a)-center(b)))){
      const a=gap===undefined?f[u]:edge+dir*gap-(dir<0?f[w]:0);
      const b=target-align*f[h];
      positions.set(f.id,row?{x:a,y:b}:{x:b,y:a});
      edge=a+(dir>0?f[w]:0);
    }
  }
  return relocate(d,positions);
}
