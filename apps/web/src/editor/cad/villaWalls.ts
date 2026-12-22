import {footprintsOverlap,mainOutline,separateBuildings,type Region} from '../../../../api/src/drawings/geometry';
import type {Drawing,Point} from '../model';
import {setFeatures} from './features';

const add=(a:Point,u:Point,d:number)=>({x:a.x+u.x*d,y:a.y+u.y*d});
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const sub=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
// Leave a submillimetre separation at zero so a ground wall touching the
// footprint does not acquire the roof elevation from the surface hit test.
const touching=.001;
function clearance(value:number){
  if(!Number.isFinite(value)||value<0)throw Error('Enter a gap of zero or more.');
  return Math.max(touching,value);
}
function edges(points:Point[]){
  const sign=points.reduce((v,p,i)=>v+cross(p,points[(i+1)%points.length]),0)>0?1:-1;
  return points.map((a,index)=>{
    const b=points[(index+1)%points.length],v=sub(b,a),length=Math.hypot(v.x,v.y);
    const u={x:v.x/length,y:v.y/length},n={x:u.y*sign,y:-u.x*sign};
    return {a,b,index,u,n,length};
  });
}
export const villaEdges=(d:Drawing)=>edges(mainOutline(d.roof));
function corner(p:Point,n:Point,m:Point,a:number,b:number){
  const det=cross(n,m);
  if(Math.abs(det)<1e-6)throw Error('Choose two sides that form a corner.');
  return {x:p.x+(a*m.y-b*n.y)/det,y:p.y+(b*n.x-a*m.x)/det};
}
export type WallPlan={edge:number;gap:number;joined:boolean;nextGap:number;height:number;thickness:number;start:number;end:number};
export const initialWall:WallPlan={edge:0,gap:200,joined:false,nextGap:200,height:250,thickness:20,start:0,end:0};
function validate(d:Drawing,r:Region){
  const next=setFeatures(d,[r]);
  if([mainOutline(d.roof),...separateBuildings(d.roof).map(v=>v.points)].some(points=>footprintsOverlap(points,r.points)))
    throw Error('The wall crosses a building. Adjust the gap or shorten the wall.');
  return next;
}

export function planWall(d:Drawing,id:string,plan:WallPlan):Region{
  const {edge,gap,joined,nextGap,thickness:t,height,start,end}=plan;
  const faces=villaEdges(d),a=faces[edge],b=joined?faces[(edge+1)%faces.length]:a;
  if(!a||!(t>=1&&t<=1000&&height>=1&&height<=10000))throw Error('Check the side, thickness and height.');
  const first=clearance(gap),last=joined?clearance(nextGap):first;
  const from=add(a.a,a.u,-start),to=add(b.b,b.u,end);
  function line(offset:number){
    const points=[add(from,a.n,first+offset)];
    if(joined)points.push(corner(a.b,a.n,b.n,first+offset,last+offset));
    points.push(add(to,b.n,last+offset));
    if(dot(sub(points[1],points[0]),a.u)<=t||dot(sub(points.at(-1)!,points.at(-2)!),b.u)<=t)
      throw Error('Shorten the gap or extend the wall past the corner.');
    return points;
  }
  const r:Region={id,name:'Villa wall '+(edge+1)+(joined?' + '+(b.index+1):''),kind:'Parapet',height,margin:0,azimuth:180,tilt:0,
    points:[...line(0),...line(t).reverse()]};
  validate(d,r);
  if(villaGaps(d,r).length<(joined?2:1))throw Error('Keep each side alongside a villa face.');
  return r;
}

// Pair the two long faces of each leg by their overlap, independent of point
// order. Existing joined polygons may have been reversed or renumbered by union.
export function villaGaps(d:Drawing,r:Region){
  const faces=villaEdges(d),sides=edges(r.points);
  return sides.flatMap(inner=>{
    const candidates=faces.flatMap(face=>{
      if(dot(face.n,inner.n)>-.99999999)return [];
      const n=face.n,u=face.u;
      const along=(p:Point)=>dot(sub(p,face.a),u);
      const distance=(p:Point)=>dot(sub(p,face.a),n);
      const lo=Math.min(along(inner.a),along(inner.b)),hi=Math.max(along(inner.a),along(inner.b));
      const gap=distance(inner.a);
      if(gap<-.001||Math.abs(distance(inner.b)-gap)>.01)return [];
      return sides.flatMap(outer=>{
        if(dot(outer.n,n)<.99999999)return [];
        const thickness=distance(outer.a)-gap;
        const left=Math.max(lo,Math.min(along(outer.a),along(outer.b)));
        const right=Math.min(hi,Math.max(along(outer.a),along(outer.b)));
        const l=Math.max(0,left),h=Math.min(face.length,right);
        if(thickness<.01||right-left<=thickness||h-l<.01)return [];
        const from=add(face.a,u,(l+h)/2);
        return [{inner:inner.index,outer:outer.index,face:face.index,n,gap:gap<=touching+1e-7?0:gap,
          distance:gap,thickness,overlap:h-l,from,to:add(from,n,gap)}];
      });
    });
    // The same wall can face multiple parallel edges of a recessed villa.
    // Compare thickness at plan precision so roundoff after a turn cannot
    // select the far side of a recess instead of the nearest facade.
    return candidates.sort((a,b)=>Math.round((a.thickness-b.thickness)*1000)||
      Math.round((a.gap-b.gap)*1000)||b.overlap-a.overlap).slice(0,1);
  }).sort((a,b)=>a.face-b.face);
}
export type VillaGap=ReturnType<typeof villaGaps>[number];

export function adjustVillaGap(d:Drawing,r:Region,g:VillaGap,value:number):Drawing{
  const sides=edges(r.points),delta=clearance(value)-g.distance;
  const moved=(i:number)=>i===g.inner||i===g.outer;
  const points=sides.map((s,i)=>{
    const prev=sides[(i+sides.length-1)%sides.length];
    if(!moved(i)&&!moved(prev.index))return s.a;
    // Intersect each displaced line with the fixed adjoining line. This
    // extends or shortens the return without shifting its villa clearance.
    return corner(s.a,prev.n,s.n,moved(prev.index)?delta*dot(g.n,prev.n):0,moved(i)?delta*dot(g.n,s.n):0);
  });
  const wall={...r,points},after=edges(points);
  const gaps=villaGaps(d,wall);
  if(after.some((s,i)=>dot(s.u,sides[i].u)<.999999)||
    villaGaps(d,r).some(old=>!gaps.some(v=>v.inner===old.inner&&v.face===old.face&&
      Math.abs(v.gap-(old.inner===g.inner?value:old.gap))<.01)))
    throw Error('This gap would remove a side or change its reference. Check the corner.');
  let next=validate(d,wall);
  // A moving corner can change a fixed face's start. Preserve attachment
  // positions along the tangent and let the editor re-anchor their normal.
  function along(edge:number,offset:number,half:number){
    const s=sides[edge],v=offset-dot(sub(points[edge],s.a),s.u);
    if(v<half-1e-6||v>after[edge].length-half+1e-6)throw Error('Move equipment or openings away from the corner first.');
    return v;
  }
  const e=d.engineering;
  if(e?.boards?.some(b=>b.mount?.wallId===r.id)){
    const boards=e.boards.map(b=>{
      const m=b.mount;
      return m?.wallId===r.id?{...b,mount:{...m,along:along(m.edge,m.along,m.width/2)}}:b;
    });
    next={...next,engineering:{...e,boards,revision:e.revision+1}};
  }
  const shift=<T extends {edge:number;alongM:number}>(m:T,half=0)=>({...m,alongM:along(m.edge,m.alongM*100,half)/100});
  return {...next,
    inverters:d.inverters.map(i=>i.wallMount?.wallId===r.id?{...i,wallMount:shift(i.wallMount,45)}:i),
    wallPassages:d.wallPassages?.map(p=>p.wallId===r.id?{...p,entry:shift(p.entry),exit:shift(p.exit)}:p)};
}
