import {mountHeight} from './mounting';
import {moduleAngles} from './inclination';
import {SpatialIndex} from './spatial';
// SolarCAD model space in metres. Right/up on plan are +X/+Y, height is +Z.
import type {Doc} from './layout/optimize';
export type V={x:number;y:number;z:number};
export const v=(x:number,y:number,z:number):V=>({x,y,z});
export const sub=(a:V,b:V)=>v(a.x-b.x,a.y-b.y,a.z-b.z);
export const add=(a:V,b:V)=>v(a.x+b.x,a.y+b.y,a.z+b.z);
export const mul=(a:V,s:number)=>v(a.x*s,a.y*s,a.z*s);
export const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z;
export const rad=Math.PI/180;
const {sin,cos,tan,sqrt}=Math;
const planar=(p:{x:number;y:number})=>v(p.x/100,-p.y/100,0);
const heading=(a:number)=>v(sin(a*rad),cos(a*rad),0);
export const normal=(tilt:number,az:number)=>add(mul(heading(az),sin(tilt*rad)),v(0,0,cos(tilt*rad)));
export type Location={latitude:number;longitude:number;timezone:string};
const formatters=new Map<string,Intl.DateTimeFormat>();
function civilOffset(time:number,tz:string){
  let f=formatters.get(tz);
  if(!f){
    f=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'});
    if(formatters.size>64)formatters.clear();
    formatters.set(tz,f);
  }
  const p=Object.fromEntries(f.formatToParts(time).map(x=>[x.type,Number(x.value)]));
  return (Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute)-time)/60000;
}
// NOAA fractional-year approximation. Uses the civil offset at the requested local time.
export function solarPosition(site:Location,date:string,minutes:number,north=0){
  const day=Date.parse(date+'T00:00:00Z'),year=new Date(day).getUTCFullYear();
  const jan=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-jan)/86400000;
  const local=day+minutes*60000;
  const utc=local-civilOffset(local,site.timezone)*60000;
  const offset=civilOffset(utc,site.timezone);
  const valid=civilOffset(local-offset*60000,site.timezone)===offset;
  const g=2*Math.PI/days*((day-jan)/86400000+minutes/1440-.5);
  const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g));
  const dec=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g);
  const h=((minutes+eq+4*site.longitude-offset)/4-180)*rad,lat=site.latitude*rad;
  const east=-cos(dec)*sin(h),N=cos(lat)*sin(dec)-sin(lat)*cos(dec)*cos(h);
  const up=sin(lat)*sin(dec)+cos(lat)*cos(dec)*cos(h);
  const azimuth=(Math.atan2(east,N)/rad+360)%360;
  const elevation=Math.atan2(up,sqrt(east*east+N*N))/rad;
  return {elevation,azimuth,offset,valid,direction:normal(90-elevation,azimuth+north)};
}
export function projectShadow(p:V,sun:V){
  return sun.z>0?sub(p,mul(sun,p.z/sun.z)):undefined;
}
export function inside(p:V,poly:V[]){
  let hit=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }
  return hit;
}
export type Solid={id:string;name:string;kind:string;top:V[];base:number;normal:V;tilt:number;azimuth:number};
export type Module3D=Solid&{table?:{x:number;y:number;w:number;h:number;clearance:number};watts:number;mount?:string;surface?:string;feet:V[];center:V;inverter:string|null};
type Input=Pick<Doc,'roof'|'structures'|'panels'|'strings'|'inverters'|'ratings'>;
export function buildScene(d:Input){
  const {roof}=d,north=roof.north??0;
  const outline=(roof.boundary??[{x:0,y:0},{x:roof.width,y:0},{x:roof.width,y:roof.height},{x:0,y:roof.height}]).map(planar);
  const deck:Solid={id:'deck',name:'Roof deck',kind:'Deck',base:-(roof.buildingHeightM??.45),top:outline,normal:v(0,0,1),tilt:0,azimuth:180};
  const solids=[deck];
  const faces=(roof.regions??[]).filter(a=>a.kind==='Roof face').map(r=>{
    const axis=heading(r.azimuth+north),points=r.points.map(planar),low=Math.max(...points.map(p=>dot(axis,p)));
    const slope=tan(r.tilt*rad);
    const at=(p:V)=>r.height/100+(low-dot(axis,p))*slope;
    const face={id:r.id,kind:r.kind,name:r.name,tilt:r.tilt,azimuth:r.azimuth,base:0,normal:normal(r.tilt,r.azimuth+north),
      top:points.map(p=>({...p,z:at(p)}))};
    solids.push(face);
    return {...face,at};
  });
  function surface(p:V){
    let z=0,face:typeof faces[number]|undefined;
    for(const f of faces)if(inside(p,f.top)&&f.at(p)>=z){face=f;z=f.at(p);}
    return {z,face};
  }
  for(const r of roof.regions??[]){
    if(r.kind==='Roof face')continue;
    const points=r.points.map(planar),base=Math.max(...points.map(p=>surface(p).z));
    const physical=r.kind==='Obstacle'||r.kind==='Parapet';
    solids.push({id:r.id,name:r.name,kind:r.kind,normal:v(0,0,1),base,tilt:0,azimuth:0,
      top:points.map(p=>({...p,z:physical?base+r.height/100:surface(p).z+.012}))});
  }
  const wired=new Map(d.strings.flatMap(s=>s.panels.map(id=>[id,s.inverter] as const)));
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const tables=new Map<string,{origin:V;lift:number}>();
  const panels:Module3D[]=d.panels.map((p,i)=>{
    const w=(p.footprint?.widthMm??1000)/1000,h=(p.footprint?.heightMm??2000)/1000;
    const a=(p.landscape?h:w)/2,b=(p.landscape?w:h)/2;
    const center=add(planar(p),v(a,-b,0));
    const frame=frames.get(p.structureId??'');
    const original=surface(center);
    const {tilt,azimuth}=moduleAngles(p,frame??original.face);
    const axis=heading(azimuth+north);
    const clearance=mountHeight(frame?.kind,frame?.clearanceCm)/100;
    // Rotate all distances, including gaps, around one frame axis. Keep the
    // original plan coordinates for layout, cable endpoints and support spacing.
    let shared:ReturnType<typeof tables.get>;
    if(frame?.plane){
      shared=tables.get(frame.id);
      if(!shared){
        shared={origin:add(planar(frame),v(frame.w/200,-frame.h/200,0)),lift:-Infinity};
        tables.set(frame.id,shared);
      }
      const q=dot(sub(center,shared.origin),axis);
      Object.assign(center,add(center,add(mul(axis,q*(cos(tilt*rad)-1)),v(0,0,-q*sin(tilt*rad)))));
    }
    const {face}=shared?surface(center):original;
    const corners=[v(-a,b,0),v(a,b,0),v(a,-b,0),v(-a,-b,0)].map(c=>{
      const q=dot(c,axis);
      return add(center,add(c,add(mul(axis,q*(cos(tilt*rad)-1)),v(0,0,-q*sin(tilt*rad)))));
    });
    const feet=corners.map(c=>({...c,z:shared?surface(c).z:Math.max(0,face?.at(c)??0)}));
    const lift=Math.max(...corners.map((p,i)=>feet[i].z-p.z))+clearance;
    if(shared)shared.lift=Math.max(shared.lift,lift);
    else center.z=lift;
    const top=shared?corners:corners.map(c=>({...c,z:c.z+center.z}));
    return {id:p.id,kind:'Module',name:'Module '+(i+1),tilt,azimuth,normal:normal(tilt,azimuth+north),top,feet,base:0,center,
      ...(shared&&{table:{x:p.x/100,y:p.y/100,w:2*a,h:2*b,clearance}}),
      watts:p.variant?.watts??d.ratings?.watts??500,mount:frame?.id,surface:face?.id,inverter:wired.get(p.id)??null};
  });
  // One vertical translation puts the lowest corner above the supporting roof
  // while retaining a common plane across every row, even on a sloping deck.
  for(const p of panels)if(p.table){
    const {lift}=tables.get(p.mount!)!;
    p.center.z+=lift;
    for(const q of p.top)q.z+=lift;
  }
  const inverters=d.inverters.map((inv,i)=>{
    const p=add(planar(inv),v(.5,-.48,0));
    return {id:inv.id,name:'INV-'+(i+1),center:{...p,z:surface(p).z},connected:d.strings.some(s=>s.inverter===inv.id)};
  });
  return {north,solids,panels,inverters};
}
export type Scene=ReturnType<typeof buildScene>;
export function sides(shape:Solid){
  const {top,base}=shape;
  return top.map((a,i)=>{
    const b=top[(i+1)%top.length],dx=b.x-a.x,dy=b.y-a.y;
    return {points:[a,b,{...b,z:base},{...a,z:base}],n:v(dy,-dx,0)};
  });
}
// Parallel ray projection. The plane intersection rejects geometry behind the sample.
export function shade(scene:Scene,sun:V,obstacles=true,samples=3){
  if(sun.z<=0)return scene.panels.map(()=>0);
  const flatten=(p:V)=>v(p.x-p.z*sun.x/sun.z,p.y-p.z*sun.y/sun.z,0);
  const casters:{id:string;poly:V[];n:V;k:number;d:number;l:number;r:number;t:number;b:number}[]=[];
  function cast(id:string,points:V[],n:V){
    const k=dot(sun,n);
    if(Math.abs(k)<1e-9)return;
    const poly=points.map(flatten),x=poly.map(p=>p.x),y=poly.map(p=>p.y);
    casters.push({id,poly,n,k,d:dot(n,points[0]),l:Math.min(...x),r:Math.max(...x),t:Math.min(...y),b:Math.max(...y)});
  }
  for(const o of scene.solids){
    if(o.kind!=='Roof face'&&!(obstacles&&['Obstacle','Parapet'].includes(o.kind)))continue;
    cast(o.id,o.top,o.normal);
    for(const s of sides(o))cast(o.id,s.points,s.n);
  }
  for(const p of scene.panels)cast(p.id,p.top,p.normal);
  const projected=(l:number,r:number,t:number,b:number)=>({x:l*100,y:t*100,w:r*100-l*100+1e-7,h:b*100-t*100+1e-7});
  const index=casters.length>128?new SpatialIndex(casters.map(c=>({...projected(c.l,c.r,c.t,c.b),c}))):null;
  return scene.panels.map(p=>{
    if(dot(sun,p.normal)<=0)return 0;
    const flat=p.top.map(flatten),xs=flat.map(q=>q.x),ys=flat.map(q=>q.y);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    const near:typeof casters=[];
    const consider=(c:typeof casters[number])=>{
      if(c.id!==p.id&&c.l<=r&&c.r>=l&&c.t<=b&&c.b>=t)near.push(c);
      return false;
    };
    if(index)index.some(projected(l,r,t,b),item=>consider(item.c));else casters.forEach(consider);
    if(!near.length)return 0;
    let hits=0;
    const [a,x,,y]=p.top;
    for(let i=0;i<samples;i++)for(let j=0;j<samples;j++){
      const q=add(a,add(mul(sub(x,a),(i+.5)/samples),mul(sub(y,a),(j+.5)/samples)));
      const point=flatten(q);
      if(near.some(c=>(c.d-dot(c.n,q))/c.k>1e-5&&inside(point,c.poly)))hits++;
    }
    return hits/(samples*samples);
  });
}
