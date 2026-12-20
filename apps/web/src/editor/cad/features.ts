import {middle,turn} from '../../../../api/src/drawings/rotation';
import {simplePolygon,type Region} from '../../../../api/src/drawings/geometry';
import {measureGaps,type Gap} from '../layout/spacing';
import {uid,type Drawing,type Point} from '../model';
import {roofBox} from './roofGeometry';

export type WallSettings={join?:boolean;height:number;thickness:number;outside:boolean};
export const wallDefaults:WallSettings={height:100,thickness:15,outside:false};
export const isFeature=(r:Region)=>r.kind==='Parapet'||r.kind==='Obstacle';
export const fmt=(n:number)=>+n.toFixed(4);
export function featureBox(r:Region){
  const xs=r.points.map(p=>p.x),ys=r.points.map(p=>p.y);
  const x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
export function resizeFeature(r:Region,box:ReturnType<typeof featureBox>){
  const old=featureBox(r);
  return {...r,points:r.points.map(p=>({
    x:box.x+(p.x-old.x)*box.w/old.w,y:box.y+(p.y-old.y)*box.h/old.h
  }))};
}
export function setFeatures(d:Drawing,updates:Region[]){
  const regions=d.roof.regions??[];
  const replace=new Map(updates.map(r=>[r.id,r]));
  const next=regions.map(r=>replace.get(r.id)??r);
  next.push(...updates.filter(r=>!regions.some(f=>f.id===r.id)));
  if(next.length>60)throw Error('Keep up to 60 site features per drawing.');
  for(const r of updates){
    if(!simplePolygon(r.points)||r.points.some(p=>!Number.isFinite(p.x+p.y)||Math.max(Math.abs(p.x),Math.abs(p.y))>10000))
      throw Error('Use a valid outline within 100 m of the origin.');
    if(!(r.height>=0&&r.height<=10000&&r.margin>=0&&r.margin<=10000))throw Error('Check height and setback.');
  }
  return {...d,roof:{...d.roof,regions:next}};
}
function feature(wall:boolean,name:string,points:Point[],height:number):Region{
  return {id:uid(),kind:wall?'Parapet':'Obstacle',name,points,height,margin:0,tilt:0,azimuth:180};
}
export function drawFeature(a:Point,b:Point,wall:boolean,settings:WallSettings,n:number){
  let {x,y}=a,w=b.x-x,h=b.y-y;
  if(wall){
    if(Math.abs(w)>=Math.abs(h)){h=settings.thickness;y-=h/2;}
    else{w=settings.thickness;x-=w/2;}
  }
  if(Math.min(Math.abs(w),Math.abs(h))<1)return;
  return feature(wall,(wall?'Wall ':'Obstacle ')+n,[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}],wall?settings.height:100);
}

// Intersect adjacent offset edges to keep the wall corners closed on angled roofs.
export function perimeter(d:Drawing,settings:WallSettings,edges:number[]){
  const {points,rectangle}=roofBox(d.roof),n=points.length;
  if(!edges.length||edges.some(i=>i<0||i>=n))throw Error('Choose a roof edge for the wall.');
  const clockwise=points.reduce((sum,a,i)=>{
    const b=points[(i+1)%n];return sum+a.x*b.y-b.x*a.y;
  },0)>0;
  const t=settings.thickness*(clockwise!==settings.outside?1:-1);
  const normals=points.map((a,i)=>{
    const b=points[(i+1)%n],x=b.x-a.x,y=b.y-a.y,len=Math.hypot(x,y);
    return {x:-y/len,y:x/len};
  });
  const inset=points.map((p,i)=>{
    const a=normals[(i+n-1)%n],b=normals[i],f=t/(1+a.x*b.x+a.y*b.y);
    return {x:fmt(p.x+(a.x+b.x)*f),y:fmt(p.y+(a.y+b.y)*f)};
  });
  if(!simplePolygon(inset)||inset.some((p,i)=>{
    const j=(i+1)%n;
    return (inset[j].x-p.x)*(points[j].x-points[i].x)+(inset[j].y-p.y)*(points[j].y-points[i].y)<=0;
  }))throw Error('The wall is too thick for these roof corners.');
  return edges.map(i=>{
    const j=(i+1)%n,side=rectangle?['Top','Right','Bottom','Left'][i]:'Edge '+(i+1);
    const name='Wall · '+side;
    const wall=feature(true,name,[points[i],points[j],inset[j],inset[i]],settings.height);
    const existing=d.roof.regions?.find(r=>r.name===name&&r.kind==='Parapet'&&r.points.length===4&&
      r.points.slice(0,2).every((p,k)=>p.x===wall.points[k].x&&p.y===wall.points[k].y));
    return existing?{...existing,points:wall.points,height:wall.height}:wall;
  });
}

// Measure from the real polygon edges. Ignore unrelated walls when finding
// this object's clearance, and move the feature rather than the fixed rack.
export function featureGaps(d:Drawing,r:Region){
  const isolated={...d,structures:[],roof:{...d.roof,regions:[r]}};
  return (d.structures??[]).flatMap(s=>measureGaps(isolated,s,true)
    .filter(g=>g.target===r.id).map(g=>({...g,name:s.name,target:s.id})));
}
export function moveForGap(d:Drawing,r:Region,g:Gap,value:number){
  const box=featureBox(r);
  const delta=(value-g.distance)*(['Top','Left'].includes(g.side)?-1:1);
  if(g.side==='Top'||g.side==='Bottom')box.y+=delta;else box.x+=delta;
  const next=resizeFeature(r,box);
  const gap=featureGaps(d,next).find(a=>a.target===g.target&&a.side===g.side);
  if(!gap||Math.abs(gap.distance-value)>.001)throw Error('Cannot reach this gap on the selected side.');
  return next;
}

// A skewed polygon starts with its plan bounds. A rectangle keeps its real
// side lengths and bearing even when its plan bounds are much larger.
export function rectangleInfo(r:Region){
  const box=featureBox(r),origin=middle(box);
  const [a,b,c,d]=r.points;
  if(r.points.length===4){
    const u={x:b.x-a.x,y:b.y-a.y},v={x:d.x-a.x,y:d.y-a.y};
    const w=Math.hypot(u.x,u.y),h=Math.hypot(v.x,v.y);
    if(w&&h&&Math.abs(u.x*v.x+u.y*v.y)<.0003*(w+h)&&Math.hypot(c.x-b.x-v.x,c.y-b.y-v.y)<.0004){
      const angle=Math.atan2(u.y,u.x)*180/Math.PI;
      return {exact:true,origin,w,h,angle};
    }
  }
  return {exact:false,origin,w:box.w,h:box.h,angle:0};
}
export function rectangle(r:Region,w:number,h:number,angle:number,origin=middle(featureBox(r))){
  const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
    turn({x:origin.x+x*w/2,y:origin.y+y*h/2},origin,angle));
  return {...r,points};
}
