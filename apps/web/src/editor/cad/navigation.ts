import type {Drawing,Point} from '../model';
import {mainOutline} from '../../../../api/src/drawings/geometry';
import {panelShapes,corners,boundsOf} from './levels';
import {world} from '../../../../api/src/drawings/rotation';
import {cabinets} from '../../../../api/src/drawings/plan-geometry';

export function buildingAngle(d:Drawing,ids:string[]){
  const panel=panelShapes(d).find(({p,frame})=>ids.includes(p.id)||ids.includes(frame?.id??''));
  const wall=d.roof.regions?.find(r=>ids.includes(r.id));
  const level=wall?.kind==='Roof face'?wall.id:wall?.wallSupport??panel?.level;
  const points=d.roof.regions?.find(r=>r.id===level)?.points??mainOutline(d.roof);
  let longest=0,angle=0;
  points.forEach((a,i)=>{
    const b=points[(i+1)%points.length],n=Math.hypot(a.x-b.x,a.y-b.y);
    if(n>longest){longest=n;angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;}
  });
  return angle-Math.round(angle/90)*90;
}
export function nearestLine(d:Drawing,p:Point,radius:number){
  let angle:number|undefined;
  function path(points:Point[],closed=true){
    points.forEach((a,i)=>{
      const b=points[i+1]??(closed?points[0]:undefined);
      if(!b)return;
      const x=b.x-a.x,y=b.y-a.y;
      const t=Math.min(1,Math.max(0,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
      const distance=Math.hypot(a.x+t*x-p.x,a.y+t*y-p.y);
      if(distance<radius&&x*x+y*y>1e-6){
        radius=distance;angle=Math.atan2(y,x)*180/Math.PI;
      }
    });
  }
  path(mainOutline(d.roof));
  d.roof.regions?.forEach(r=>path(r.points));
  d.linework?.forEach(l=>path(l.points,l.closed));
  d.structures?.forEach(s=>path(corners(s).map(p=>world(p,s))));
  panelShapes(d).forEach(s=>path(s.points));
  if(!d.roofPlan?.hidden)d.roofPlan?.layers?.forEach(l=>!l.hidden&&l.paths.forEach(v=>path(v.points,v.closed)));
  return angle;
}
export function isolate(d:Drawing,kind:string,selected:string[]){
  const ids=new Set<string>(['isolate:'+kind]),shapes=panelShapes(d);
  const keep=(id:string,category:string,level?:string)=>{
    if(kind!==category&&kind!=='level/'+level&&!(kind==='Selection'&&selected.includes(id)))ids.add(id);
  };
  keep('deck','Building','deck');
  for(const r of d.roof.regions??[])keep(r.id,r.kind==='Parapet'?'Walls':'Building',r.kind==='Roof face'?r.id:r.wallSupport??'deck');
  for(const {p,level,frame} of shapes)if(!(kind==='Selection'&&selected.includes(frame?.id??'')))keep(p.id,'Panels',level);
  for(const s of d.structures??[])keep(s.id,'Structures',shapes.find(v=>v.frame?.id===s.id)?.level??'deck');
  const mount=(wall?:string)=>d.roof.regions?.find(r=>r.id===wall)?.wallSupport??wall??'deck';
  for(const i of d.inverters)keep(i.id,'Equipment',mount(i.wallMount?.wallId));
  for(const b of cabinets(d))keep(b.id,'Equipment',mount(d.engineering?.boards?.find(x=>x.id===b.id)?.mount?.wallId));
  return ids;
}
export function objectBox(d:Drawing,id:string){
  const frame=d.structures?.find(s=>s.id===id),board=cabinets(d).find(b=>b.id===id),inv=d.inverters.find(i=>i.id===id);
  const points=id==='deck'?mainOutline(d.roof):frame?corners(frame).map(p=>world(p,frame)):
    board?corners(board):inv?corners({...inv,w:100,h:120}):d.roof.regions?.find(s=>s.id===id)?.points??
    d.linework?.find(l=>l.id===id)?.points??panelShapes(d).find(v=>v.p.id===id)?.points;
  return points?.length?boundsOf(points,95):undefined;
}
