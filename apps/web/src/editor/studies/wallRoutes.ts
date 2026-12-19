import {Vector3} from 'three';
import {roofAt,planeHeight,type Solid} from '../../../../api/src/drawings/solar';

const epsilon=1e-7;
const cross=(ax:number,ay:number,bx:number,by:number)=>ax*by-ay*bx;
export function compactPoints(path:Vector3[]){
  return path.filter((p,i)=>!i||p.distanceToSquared(path[i-1])>1e-14);
}

// Split at every footprint edge, including buildings crossed between two ground points.
// Evaluate each open span separately so the two sides of a step keep distinct heights.
export function followWalls(solids:Solid[],a:Vector3,b:Vector3,clearance=.055){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<epsilon)return [a,b];
  const cuts=[0,1];
  for(const s of solids){
    if(s.kind!=='Roof face'&&s.kind!=='Deck')continue;
    for(let i=0;i<s.top.length;i++){
      const p=s.top[i],q=s.top[(i+1)%s.top.length],ex=q.x-p.x,ey=q.y-p.y;
      const det=cross(dx,dy,ex,ey);
      if(Math.abs(det)<1e-10)continue;
      const t=cross(p.x-a.x,p.y-a.y,ex,ey)/det,u=cross(p.x-a.x,p.y-a.y,dx,dy)/det;
      if(t>epsilon&&t<1-epsilon&&u>=-epsilon&&u<=1+epsilon)cuts.push(t);
    }
  }
  const at=(t:number)=>new Vector3(a.x+dx*t,a.y+dy*t,0);
  const stops=cuts.sort((l,r)=>l-r).filter((v,i)=>!i||v-cuts[i-1]>epsilon);
  const spans=stops.slice(1).map((t,i)=>{
    const face=roofAt(solids,at((t+stops[i])/2)).face;
    const point=(u:number)=>{
      const v=at(u);
      v.z=(face?planeHeight(face,v):solids[0].base)+clearance;
      return v;
    };
    return {lo:point(stops[i]),hi:point(t),room:Math.min(.055,len*(t-stops[i])*.25)};
  });
  const result:Vector3[]=[a];
  function join(l:Vector3,r:Vector3,before:number,after:number){
    if(Math.abs(l.z-r.z)<epsilon)return;
    // Put the riser against the exposed face, clear of the wall mesh.
    const t=(l.z<r.z?-before:after)/len;
    result.push(new Vector3(l.x+dx*t,l.y+dy*t,l.z),new Vector3(r.x+dx*t,r.y+dy*t,r.z));
  }
  spans.forEach((s,i)=>{
    const prev=spans[i-1];
    if(prev&&Math.abs(prev.hi.z-s.lo.z)<epsilon)result.push(s.lo);
    else join(prev?.hi??a,s.lo,prev?.room??0,s.room);
  });
  const last=spans.at(-1)!;
  join(last.hi,b,last.room,0);
  result.push(b);
  return compactPoints(result);
}

export function followsDifferentDecks(solids:Solid[],path:{x:number;y:number}[]){
  const points=path.map(p=>new Vector3(p.x/100,-p.y/100,0));
  const first=roofAt(solids,points[0]).face;
  if(points.some(p=>roofAt(solids,p).face!==first))return true;
  if(solids.length===1&&first&&first.top.length===4&&first.top.every((p,i)=>{
    const q=first.top[(i+1)%4];return p.x===q.x||p.y===q.y;
  }))return false;
  for(const [i,p] of points.entries()){
    p.z=roofAt(solids,p).z+.055;
    if(i&&followWalls(solids,points[i-1],p).length>2)return true;
  }
  return false;
}
