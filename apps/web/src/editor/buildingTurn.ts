import {buildingIssue,contains,mainOutline,separateBuildings} from '../../../api/src/drawings/geometry';
import {cabinetPaths} from '../../../api/src/drawings/plan-geometry';
import {lane,trayError,trayPoints} from '../../../api/src/drawings/trayGeometry';
import {middle,turn} from '../../../api/src/drawings/rotation';
import {dimensions,type Drawing,type Point} from './model';
import {normalize} from './layout/rotationDrag';
import {transformPlan} from './cad/planTransform';

export function buildings(d:Drawing){
  return [{id:'deck',name:'Main building',points:mainOutline(d.roof)},...separateBuildings(d.roof)];
}
export type Building=ReturnType<typeof buildings>[number];
function centre(points:Point[]){
  return {x:points.reduce((n,p)=>n+p.x,0)/points.length,y:points.reduce((n,p)=>n+p.y,0)/points.length};
}
export const pivot=(b:Building)=>centre(b.points);
export function belongs(p:Point,b:Building){
  return contains(p,b.points)||b.points.some((a,i)=>{
    const q=b.points[(i+1)%b.points.length];
    return Math.abs(Math.hypot(p.x-a.x,p.y-a.y)+Math.hypot(p.x-q.x,p.y-q.y)-Math.hypot(q.x-a.x,q.y-a.y))<1e-7;
  });
}

export function turnBuilding(d:Drawing,b:Building,degrees:number):Drawing{
  return transformBuilding(d,b,degrees);
}
export function moveBuilding(d:Drawing,b:Building,offset:Point):Drawing{
  return transformBuilding(d,b,0,offset);
}

// Outside parapets share a roof edge even when their centres lie off the roof.
export function sharesEdge(points:Point[],b:Building){
  return b.points.some((a,i)=>{
    const end=b.points[(i+1)%b.points.length],dx=end.x-a.x,dy=end.y-a.y,len=Math.hypot(dx,dy);
    const along=(p:Point)=>((p.x-a.x)*dx+(p.y-a.y)*dy)/len;
    const near=(p:Point)=>Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)<=len*.01;
    return points.some((p,j)=>{
      const q=points[(j+1)%points.length];
      if(!near(p)||!near(q))return false;
      const u=along(p),v=along(q);
      return Math.min(len,Math.max(u,v))-Math.max(0,Math.min(u,v))>.01;
    });
  });
}

function transformBuilding(d:Drawing,b:Building,degrees:number,offset?:Point):Drawing{
  if(!normalize(degrees)&&!offset?.x&&!offset?.y)return d;
  const origin=pivot(b),others=buildings(d).filter(f=>f.id!==b.id);
  // A whole villa turn carries the property outside the roof as well, including
  // perimeter walls, grade-level equipment and bends in the yard. Keep detached
  // buildings independent and retain the local scope of a translation.
  const whole=b.id==='deck'&&!offset;
  const here=(p:Point)=>belongs(p,b)||(whole&&!others.some(f=>belongs(p,f)));
  function move<T extends Point>(p:T):T{
    const q=offset?{x:p.x+offset.x,y:p.y+offset.y}:turn(p,origin,degrees);
    if(!(Math.max(Math.abs(q.x),Math.abs(q.y))<=10000))throw Error('Keep geometry within 100 m of the drawing origin.');
    return {...p,...q};
  }
  function at<T extends Point>(p:T):T{return here(p)?move(p):p;}
  const inside=(points:Point[])=>here(centre(points))||points.every(here);
  const attached=new Set([b.id]);
  const shifts=new Map<string,Point>();
  const structures=d.structures?.map(s=>{
    const c=middle(s);
    if(!here(c))return s;
    if(s.positionLocked)throw Error('Unlock '+s.name+' before moving this building.');
    const next=move(c),delta={x:next.x-c.x,y:next.y-c.y};
    shifts.set(s.id,offset??delta);
    attached.add(s.id);
    if(offset)return move(s);
    return {...s,x:s.x+delta.x,y:s.y+delta.y,rotationDeg:normalize((s.rotationDeg??0)+degrees),azimuth:normalize(s.azimuth+degrees)};
  });
  const panels=d.panels.map(p=>{
    if(p.structureId){
      const shift=shifts.get(p.structureId);
      if(shift)attached.add(p.id);
      return shift?{...p,x:p.x+shift.x,y:p.y+shift.y}:p;
    }
    const c=middle({...p,...dimensions(p)});
    if(!here(c))return p;
    attached.add(p.id);
    if(offset)return move(p);
    const next=move(c);
    return {...p,x:p.x+(next.x-c.x),y:p.y+(next.y-c.y),rotationDeg:normalize((p.rotationDeg??0)+degrees)};
  });
  const roof={...d.roof,boundary:b.id==='deck'?b.points.map(move):d.roof.boundary,
    regions:d.roof.regions?.map(r=>{
      if(whole&&!r.detached&&others.some(f=>sharesEdge(r.points,f))&&!sharesEdge(r.points,b))return r;
      const edge=(r.kind==='Parapet'||r.kind==='Obstacle')&&sharesEdge(r.points,b);
      if(r.detached?r.id!==b.id:!inside(r.points)&&!(edge&&!others.some(f=>belongs(centre(r.points),f))))return r;
      attached.add(r.id);
      return {...r,points:r.points.map(move),azimuth:offset?r.azimuth:normalize(r.azimuth+degrees)};
    }),exclusions:d.roof.exclusions?.map(poly=>inside(poly)?poly.map(move):poly)};
  const issue=buildingIssue(roof);
  if(issue)throw Error(issue);
  const inverters=d.inverters.map(i=>{
    const onWall=i.wallMount&&attached.has(i.wallMount.wallId);
    if(onWall||(!i.wallMount&&here(i)))attached.add(i.id);
    return i.wallMount?i:at(i);
  });
  // Carry bends beyond an outside wall when both terminals travel together.
  // On links between buildings only bends on the moving side are translated.
  function path(points:Point[],from?:string,to?:string|null){
    const both=from&&to&&attached.has(from)&&attached.has(to);
    return points.map(p=>both&&!others.some(f=>belongs(p,f))?move(p):at(p));
  }
  const e=d.engineering;
  function cabinet<T extends {id:string;position?:Point}>(v:T){
    if(!v.position||!here(v.position))return v;
    attached.add(v.id);
    return {...v,position:move(v.position)};
  }
  const boards=e?.boards?.map(v=>{
    if(!v.mount)return cabinet(v);
    if(attached.has(v.mount.wallId))attached.add(v.id);
    return v;
  });
  const combiners=e?.combiners.map(cabinet);
  const strings=d.strings.map(s=>({...s,positive:s.positive&&path(s.positive,s.panels.at(-1),s.combiner?.id??s.inverter),
    negative:s.negative&&path(s.negative,s.panels[0],s.combiner?.id??s.inverter),
    jumpers:s.jumpers?.map(j=>({...j,points:path(j.points,j.from,j.to)}))}));
  const cableTrays=d.cableTrays?.map(t=>{
    const points=trayPoints(t);
    if(!points.some(here)&&!t.sleeveBends?.some(here))return t;
    const local=points.some(here)&&!others.some(f=>points.some(p=>belongs(p,f)));
    const shift=local?move:at;
    const next={...t,a:shift(t.a),b:shift(t.b),bends:t.bends?.map(shift),sleeveBends:t.sleeveBends?.map(shift)};
    const error=trayError(next);
    if(error)throw Error(t.name+' · '+error);
    // Lanes may overhang an edge. Preserve the exact tray membership on save.
    t.members.forEach((m,i)=>{
      const s=strings.find(v=>v.id===m.stringId);
      const bends=m.from?s?.jumpers?.find(j=>j.from===m.from&&j.to===m.to)?.points:s?.[m.pole];
      const route=lane(next,i);
      bends?.splice(m.at,route.length,...route);
    });
    return next;
  });
  const feeds=new Map(e?.runs?.length?cabinetPaths(d).map(r=>[r.feed,r]):[]);
  const runs=e?.runs?.map(r=>{
    const feed=feeds.get(r.feed);
    const points=path(r.points,feed?.inverter,feed?.cabinet);
    return points.some((p,i)=>p!==r.points[i])?{...r,points}:r;
  });
  const engineering=e&&combiners&&(boards?.some((v,i)=>v!==e.boards?.[i])||combiners.some((v,i)=>v!==e.combiners[i])||
    runs?.some((v,i)=>v!==e.runs?.[i]))?{...e,boards,combiners,runs,revision:e.revision+1}:e;
  return {...d,roof,structures,panels,inverters,engineering,strings,cableTrays,
    roofPlan:b.id==='deck'&&d.roofPlan?transformPlan(d.roofPlan,move,degrees):d.roofPlan,
    siteTexts:d.siteTexts?.map(at),
    dimensions:d.dimensions?.map(v=>({...v,anchors:v.anchors.map(a=>a.target?attached.has(a.target)?move(a):a:at(a))})),
    linework:d.linework?.map(l=>inside(l.points)?{...l,points:l.points.map(move)}:l),
    cableFit:d.cableFit&&{...d.cableFit,routes:d.cableFit.routes?.map(r=>{
      const [,from,to]=r.feed.split('/');
      return {...r,points:r.points&&path(r.points,from,to)};
    })}};
}
