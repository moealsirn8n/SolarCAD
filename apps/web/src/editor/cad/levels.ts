import {contains,crossesLevel,mainOutline,placementIssue,simplePolygon,supportFace,type Region} from '../../../../api/src/drawings/geometry';
import {localRoof,middle,world,turn,intersects,oriented} from '../../../../api/src/drawings/rotation';
import {dimensions,prepareObjectMove,type Drawing,type Point} from '../model';
import {checkEdit} from './cad';
import {setFeatures} from './features';
import {followRoofWalls,wallLevels} from './roofWalls';
import {checkFramePlacement} from '../layout/spacing';

type Box=Point&{w:number;h:number};
export const corners=({x,y,w,h}:Box)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
export function boundsOf(points:Point[],padding=0){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x=Math.min(...xs)-padding,y=Math.min(...ys)-padding;
  return {x,y,w:Math.max(...xs)+padding-x,h:Math.max(...ys)+padding-y};
}
export const heading=([p,q]:Point[])=>Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI;
export function levelBox(points:Point[],angle=heading(points),padding=0){
  const local=points.map(p=>turn(p,points[0],-angle)),box=boundsOf(local,padding);
  const transform=(p:Point)=>turn(p,points[0],angle);
  return {...box,outline:corners(box).map(transform),resize:(width:number,depth:number)=>local.map(p=>
    transform({x:box.x+(p.x-box.x)*width/box.w,y:box.y+(p.y-box.y)*depth/box.h}))};
}
export function panelShapes(d:Drawing){
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  return d.panels.map(p=>{
    const rect={...p,...dimensions(p)},frame=frames.get(p.structureId??''),host=frame??rect;
    const points=corners(rect).map(q=>world(q,host));
    const level=supportFace(d.roof,world(middle(rect),host))?.id??'deck';
    return {p,points,frame,rect,host,level};
  });
}
export function selectedOutline(d:Drawing,ids:string[],padding:number){
  const selected=new Set(ids);
  const shapes=panelShapes(d).filter(({p,frame})=>selected.has(p.id)||frame&&selected.has(frame.id));
  if(!shapes.length)throw Error('Pick panels in the preview, or draw the upper outline.');
  if(padding<0)throw Error('Use a non-negative border.');
  const pts=shapes.flatMap(({points,frame})=>frame?corners(frame).map(p=>world(p,frame)):points);
  return levelBox(pts,shapes[0].host.rotationDeg??0,padding).outline;
}

export function contained(points:Point[],outline:Point[]){
  const inside=(p:Point)=>contains(p,outline)||outline.some((a,i)=>{
    const b=outline[(i+1)%outline.length],x=b.x-a.x,y=b.y-a.y;
    return Math.abs((p.x-a.x)*y-(p.y-a.y)*x)<1e-6&&(p.x-a.x)*(p.x-b.x)+(p.y-a.y)*(p.y-b.y)<1e-6;
  });
  return points.every((a,i)=>{
    const b=points[(i+1)%points.length];
    if(!inside(a))return false;
    // Split at all boundary intersections to test concave returns, including
    // a crossing through an exact vertex.
    const ts=[0,1],x=b.x-a.x,y=b.y-a.y;
    outline.forEach((c,j)=>{
      const e=outline[(j+1)%outline.length],u=e.x-c.x,v=e.y-c.y,k=x*v-y*u;
      if(Math.abs(k)<1e-9)return;
      const t=((c.x-a.x)*v-(c.y-a.y)*u)/k,s=((c.x-a.x)*y-(c.y-a.y)*x)/k;
      if(t>0&&t<1&&s>=-1e-8&&s<=1+1e-8)ts.push(t);
    });
    ts.sort((l,r)=>l-r);
    return ts.slice(1).every((t,j)=>inside({x:a.x+x*(ts[j]+t)/2,y:a.y+y*(ts[j]+t)/2}));
  });
}

export function editLevel(d:Drawing,id:string,points:Point[],height:number,name:string,kind:Region['kind']='Roof face'){
  if(!(height>=1&&height<=(id==='deck'?100000:10000)))throw Error('Enter a height from 0.01 to 100 m.');
  if(points.length<3||points.length>60||!simplePolygon(points))throw Error('Trace 3 to 60 corners without crossing the outline.');
  if(points.some(p=>!(Math.abs(p.x)<=10000&&Math.abs(p.y)<=10000)))throw Error('Keep corners within 100 m of the drawing origin.');
  const old=d.roof.regions?.find(r=>r.id===id),isDeck=id==='deck';
  if(!isDeck&&!old?.detached&&!contained(points,mainOutline(d.roof)))throw Error('Keep the outline inside the main roof.');
  const box=boundsOf(points);
  if(isDeck&&Math.min(box.w,box.h)<=2*d.roof.setback)throw Error('Leave room for the roof setback.');
  if(isDeck&&d.roof.regions?.some(r=>r.kind==='Roof face'&&!r.detached&&!contained(r.points,points)))
    throw Error('The main roof must contain its upper levels.');
  const region:Region={kind,margin:0,tilt:0,azimuth:180,...old,id,name:name.trim()||'Top roof',points,height};
  const roof=isDeck?{...d.roof,buildingHeightM:height/100,boundary:points,width:Math.min(10000,box.w),height:Math.min(10000,box.h)}:setFeatures(d,[region]).roof;
  const next={...d,roof:followRoofWalls(d.roof,roof,id)};
  checkEdit(d,next);
  return next;
}

export function conflicts(before:Drawing,next:Drawing){
  const hits=new Set<string>();
  const split=new Set(next.structures?.filter(f=>crossesLevel(localRoof(next.roof,f),f)&&
    !crossesLevel(localRoof(before.roof,f),f)).map(s=>s.id));
  for(const {p,host,rect} of panelShapes(next)){
    if(split.has(p.structureId??''))hits.add(p.id);
    const issue=placementIssue(localRoof(next.roof,host),rect);
    if(issue&&issue!==placementIssue(localRoof(before.roof,host),rect))hits.add(p.id);
  }
  return hits;
}

export function moveToLevel(d:Drawing,ids:string[],id:string,offset:Point){
  if(!Number.isFinite(offset.x+offset.y))throw Error('Enter both offsets.');
  const target=wallLevels(d.roof).find(l=>l.id===id)!;
  const selected=new Set(ids);
  const frames=new Set(d.structures?.filter(s=>selected.has(s.id)||d.panels.some(p=>p.structureId===s.id&&selected.has(p.id))).map(s=>s.id));
  const items=panelShapes(d).filter(({p})=>selected.has(p.id)||frames.has(p.structureId??''));
  if(!items.length)throw Error('Select the panels to move.');
  const start=middle(boundsOf(items.flatMap(i=>i.points))),end=middle(boundsOf(target.points));
  const motion=prepareObjectMove(d,[...frames,...items.map(i=>i.p.id)],false);
  if(motion.fixed)throw Error('Unlock the selection before moving it.');
  const next=motion.at({x:end.x-start.x+offset.x,y:end.y-start.y+offset.y});
  checkEdit(d,next);
  checkFramePlacement(next,frames);
  const shapes=panelShapes(next),boxes=shapes.map(s=>oriented(s.rect,s.host));
  shapes.forEach(({p,rect,host,level},i)=>{
    if(!motion.moving.has(p.id))return;
    if(level!==id||placementIssue(localRoof(next.roof,host),rect))throw Error('Adjust the offsets to fit on this roof.');
    if(boxes.some((b,j)=>!motion.moving.has(shapes[j].p.id)&&intersects(boxes[i],b))||
      d.inverters.some(v=>intersects(boxes[i],oriented({...v,w:100,h:96}))))throw Error('Adjust the offsets to clear other equipment.');
  });
  return next;
}

export function planOutlines(d:Drawing){
  return (d.roofPlan?.layers??[]).filter(l=>!l.hidden).flatMap(l=>l.paths.flatMap(path=>{
    if(!path.closed||path.text||path.points.length<3||path.points.length>61)return [];
    const points=path.points.slice();
    if(Math.hypot(points[0].x-points.at(-1)!.x,points[0].y-points.at(-1)!.y)<.001)points.pop();
    const {w,h}=boundsOf(points);
    if(points.length>60||Math.max(w,h)<60||Math.min(w,h)<5||!simplePolygon(points))return [];
    const kind:Region['kind']=/wall|parapet/i.test(l.name)?'Parapet':/stair|obst|tank|vent|shaft|hvac/i.test(l.name)?'Obstacle':'Roof face';
    return [{points,kind,label:l.name+' · '+(w/100).toFixed(2)+' × '+(h/100).toFixed(2)+' m',area:w*h}];
  })).sort((a,b)=>b.area-a.area).slice(0,120);
}
