import {world} from '../../../../../api/src/drawings/rotation';
import {resolve} from '../../../../../api/src/drawings/plan-geometry';
import {simplePolygon} from '../../../../../api/src/drawings/geometry';
import {dimensions,uid,type Anchor,type Drawing,type Point,type SketchLine} from '../../model';
import {roofBox} from '../roofGeometry';

export type Shape=SketchLine&{kind:'roof'|'region'|'line'|'equipment'|'source';layer?:number;index?:number;locked?:boolean};
export type Segment={shape:Shape;i:number;a:Point;b:Point};
export const snapNames=['Endpoint','Midpoint','Intersection','Perpendicular'] as const;
export type SnapName=typeof snapNames[number];
export type Match={point:Anchor;name:SnapName};
const eps=1e-6;
export const length=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y);
const sub=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const add=(a:Point,b:Point,t=1)=>({x:a.x+b.x*t,y:a.y+b.y*t});
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const unit=(a:Point,b:Point)=>{
  const n=length(a,b);
  if(n<eps)throw Error('This edge has zero length.');
  return {x:(b.x-a.x)/n,y:(b.y-a.y)/n};
};
export function rectangle(x:number,y:number,w:number,h:number){
  return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
}

export function shapes(d:Drawing,hidden:string[]=[]){
  const result:Shape[]=[];
  const off=new Set(d.layers?.filter(l=>l.hidden).map(l=>l.id));
  if(!hidden.includes('Roof boundary')){
    result.push({kind:'roof',id:'roof',closed:true,points:roofBox(d.roof).points});
    const plan=d.roofPlan;
    if(plan&&!plan.hidden&&plan.opacity!==0)plan.layers?.forEach((l,layer)=>{
      if(l.hidden||!l.opacity)return;
      l.paths.forEach((p,index)=>{
        if(!p.text&&p.points.length>1)result.push({kind:'source',...p,id:'source-'+layer+'-'+index,layer,index,locked:plan.locked||l.locked});
      });
    });
  }
  for(const r of d.roof.regions??[])if(!r.layer||!off.has(r.layer))
    result.push({kind:'region',id:r.id,points:r.points,closed:true});
  if(!hidden.includes('Mounting frames'))for(const s of d.structures??[])
    result.push({kind:'equipment',id:s.id,points:rectangle(s.x,s.y,s.w,s.h).map(q=>world(q,s)),closed:true});
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  if(!hidden.includes('PV modules'))for(const p of d.panels)if(!p.layer||!off.has(p.layer)){
    const {w,h}=dimensions(p);
    result.push({kind:'equipment',id:p.id,points:rectangle(p.x,p.y,w,h).map(q=>world(q,frames.get(p.structureId??''))),closed:true});
  }
  for(const path of d.linework??[])result.push({...path,kind:'line'});
  return result;
}

export function segments(list:Shape[]){
  const all:Segment[]=[];
  for(const shape of list)shape.points.forEach((a,i)=>{
    const b=shape.points[i+1]??(shape.closed?shape.points[0]:undefined);
    if(b&&length(a,b)>eps)all.push({shape,i,a,b});
  });
  return all;
}
function within(t:number){return t>=-eps&&t<=1+eps;}
function projection(p:Point,{a,b}:Segment){
  const v=sub(b,a),t=dot(sub(p,a),v)/dot(v,v);
  return {t,point:add(a,v,Math.max(0,Math.min(1,t)))};
}
function crossing(a:Point,b:Point,c:Point,d:Point){
  const u=sub(b,a),v=sub(d,c),w=sub(c,a),det=cross(u,v);
  if(Math.abs(det)<eps)return;
  const t=cross(w,v)/det;
  return {t,s:cross(w,u)/det,point:add(a,u,t)};
}

export function nearby(edges:Segment[],at:Point,tolerance:number){
  return edges.filter(({a,b})=>at.x>=Math.min(a.x,b.x)-tolerance&&at.x<=Math.max(a.x,b.x)+tolerance&&
    at.y>=Math.min(a.y,b.y)-tolerance&&at.y<=Math.max(a.y,b.y)+tolerance)
    .map(edge=>({edge,dist:length(at,projection(at,edge).point)})).filter(v=>v.dist<=tolerance)
    .sort((a,b)=>a.dist-b.dist);
}

function anchor(edge:Segment,t:number):Anchor{
  const {shape,i,a,b}=edge;
  t=Math.max(0,Math.min(1,t));
  const p=add(a,sub(b,a),t);
  if(shape.kind==='source')return p;
  const target=shape.kind==='roof'?undefined:shape.id;
  return {...p,target,vertex:t===1?(i+1)%shape.points.length:i,fraction:t===1||!t?undefined:t};
}
export function matchSnap(edges:Segment[],at:Point,tolerance:number,enabled:readonly SnapName[],origin?:Point){
  const near=nearby(edges,at,tolerance).slice(0,64);
  let match:Match|undefined,best=tolerance+eps;
  function offer(point:Anchor,name:SnapName){
    const dist=length(point,at);
    if(dist+eps<best){best=dist;match={point,name};}
  }
  for(const {edge} of near){
    if(enabled.includes('Endpoint')){offer(anchor(edge,0),'Endpoint');offer(anchor(edge,1),'Endpoint');}
    if(enabled.includes('Midpoint'))offer(anchor(edge,.5),'Midpoint');
  }
  if(enabled.includes('Intersection'))for(let i=0;i<near.length;i++)for(let j=0;j<i;j++){
    const a=near[i].edge,b=near[j].edge;
    const hit=crossing(a.a,a.b,b.a,b.b);
    if(hit&&within(hit.t)&&within(hit.s))offer(hit.point,'Intersection');
  }
  if(origin&&enabled.includes('Perpendicular'))for(const {edge} of near){
    const hit=projection(origin,edge);
    if(within(hit.t)&&length(origin,hit.point)>eps)offer(anchor(edge,hit.t),'Perpendicular');
  }
  return match;
}

export function pathsInBox(lines:SketchLine[],a:Point,b:Point,cross:boolean){
  const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);
  const inside=(p:Point)=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom;
  const corners=rectangle(left,top,right-left,bottom-top);
  return lines.filter(line=>{
    if(!cross)return line.points.every(inside);
    if(line.points.some(inside))return true;
    return line.points.some((p,i)=>{
      const q=line.points[i+1]??(line.closed?line.points[0]:undefined);
      return q&&corners.some((c,j)=>{
        const hit=crossing(p,q,c,corners[(j+1)%4]);
        return hit&&within(hit.t)&&within(hit.s);
      });
    });
  }).map(l=>l.id);
}

export function cut(edge:Segment,boundary:Segment,at:Point,extend:boolean){
  const {a,b,shape,i}=edge;
  const joint=crossing(a,b,boundary.a,boundary.b);
  if(!joint||!within(joint.s))throw Error('Choose a boundary that crosses the edge or its extension.');
  if(extend?within(joint.t):joint.t<=eps||joint.t>=1-eps)
    throw Error(extend?'This edge already meets the boundary.':'Pick a crossing inside the edge.');
  const first=extend?joint.t<0:projection(at,edge).t<joint.t;
  if(!shape.closed){
    if(extend&&(first?i!==0:i!==shape.points.length-2))throw Error('Extend from an end of the path.');
    return first?[joint.point,...shape.points.slice(i+1)]:[...shape.points.slice(0,i+1),joint.point];
  }
  const end=first?i:(i+1)%shape.points.length;
  return shape.points.map((p,k)=>k===end?joint.point:p);
}

export function fillet(shape:Shape,i:number,radius:number){
  const {points,closed}=shape,n=points.length;
  if(!closed&&(i===0||i===n-1))throw Error('Choose a corner between two connected edges.');
  const p=points[i],a=points[(i+n-1)%n],b=points[(i+1)%n];
  const u=unit(p,a),v=unit(p,b),half=Math.acos(Math.max(-1,Math.min(1,dot(u,v))))/2;
  if(Math.abs(cross(u,v))<eps)throw Error('A fillet needs a change of direction.');
  const reach=radius/Math.tan(half);
  if(!(radius>0&&reach<Math.min(length(p,a),length(p,b))-eps))throw Error('Choose a smaller positive radius for this corner.');
  const center=add(p,unit({x:0,y:0},add(u,v)),radius/Math.sin(half));
  const from=sub(add(p,u,reach),center),to=sub(add(p,v,reach),center);
  const sweep=Math.atan2(cross(from,to),dot(from,to)),angle=Math.atan2(from.y,from.x);
  const steps=Math.max(3,Math.ceil(Math.abs(sweep)/(Math.PI/16)));
  const arc=Array.from({length:steps+1},(_,k)=>{
    const t=angle+sweep*k/steps;
    return add(center,{x:Math.cos(t),y:Math.sin(t)},radius);
  });
  return [...points.slice(0,i),...arc,...points.slice(i+1)];
}

export function offsetPath(shape:Shape,amount:number){
  if(!Number.isFinite(amount)||!amount)throw Error('Enter a non-zero offset.');
  const {closed,points}=shape;
  const area=points.reduce((sum,p,i)=>sum+cross(p,points[(i+1)%points.length]),0);
  const signed=closed&&area>0?-amount:amount;
  const shifted=segments([shape]).map(({a,b})=>{
    const v=unit(a,b),by={x:-v.y*signed,y:v.x*signed};
    return {a:add(a,by),b:add(b,by)};
  });
  if(shifted.length!==points.length-(closed?0:1))throw Error('Remove duplicate vertices first.');
  const result=points.map((p,i)=>{
    const before=shifted[i-1]??(closed?shifted.at(-1):undefined),after=shifted[i];
    if(!before)return after.a;
    if(!after)return before.b;
    const hit=crossing(before.a,before.b,after.a,after.b);
    if(!hit&&length(before.b,after.a)>eps)throw Error('Cannot offset a reversing edge.');
    return hit?.point??after.a;
  });
  if(shifted.some(({a,b},i)=>dot(sub(b,a),sub(result[(i+1)%result.length],result[i]))<=eps))
    throw Error('This offset collapses an edge. Reduce the distance.');
  return result;
}

export function proposedPath(action:string|undefined,edge:Segment,at:Point,cm:number,boundary?:Segment){
  const {shape,i,a,b}=edge;
  if(shape.locked)throw Error('Unlock the source layer first.');
  if(action==='Offset')return offsetPath(shape,cm);
  if(shape.kind==='equipment')throw Error('Use an equipment edge as a boundary only. Edit a line or outline.');
  if(action==='Fillet'){
    const corner=length(at,a)<=length(at,b)?i:(i+1)%shape.points.length;
    return fillet(shape,corner,cm);
  }
  if(boundary)return cut(edge,boundary,at,action==='Extend');
}

export function validPath(points:Point[],closed:boolean,limit=60){
  if(points.length>limit||points.length<(closed?3:2))throw Error('Use '+(closed?3:2)+' to '+limit+' vertices per path.');
  if(points.some((p,i)=>!(Math.max(Math.abs(p.x),Math.abs(p.y))<=10000)||i&&length(points[i-1],p)<.0001))
    throw Error('Keep separate vertices within 100 m of the drawing origin.');
  if(closed&&!simplePolygon(points))throw Error('The new outline would cross or collapse.');
}
export function addLine(d:Drawing,points:Point[],closed:boolean){
  validPath(points,closed);
  if((d.linework?.length??0)>=300)throw Error('This drawing already has 300 paths.');
  const line={id:uid(),points:points.map(({x,y})=>({x,y})),closed};
  return {...d,linework:[...d.linework??[],line]};
}
export function updateShape(d:Drawing,shape:Shape,points:Point[]):Drawing{
  if(shape.locked||shape.kind==='equipment')throw Error('Select unlocked linework or site geometry.');
  validPath(points,shape.closed,shape.kind==='source'&&!shape.closed?512:60);
  // A fillet adds vertices and trimming an open path can remove them. Keep
  // references on surviving corners instead of interpreting stale indices.
  if(shape.kind!=='source'&&d.dimensions?.length&&points.length!==shape.points.length){
    const target=shape.kind==='roof'?undefined:shape.id;
    const dimensions=d.dimensions.map(m=>{
      const anchors=m.anchors.map((a,k)=>{
        if(a.vertex==null||a.target!==target)return a;
        const old=shape.points[a.vertex];
        const vertex=old?points.findIndex(p=>length(p,old)<eps):-1;
        if(vertex>=0&&(!a.fraction||length(points[(vertex+1)%points.length],shape.points[(a.vertex+1)%shape.points.length])<eps))
          return {...a,vertex};
        if(m.lockedCm!=null)throw Error('Unlock the dimension attached to this corner before changing it.');
        const {x,y}=resolve(d,m).pts[k];
        return {x,y};
      });
      return {...m,anchors};
    });
    d={...d,dimensions};
  }
  if(shape.kind==='roof'){
    const roof={...d.roof,boundary:points};
    const {width,height}=roofBox(roof);
    if(Math.min(width,height)<=roof.setback*2||Math.max(width,height)>10000)throw Error('Check the roof span and setback.');
    return {...d,roof:{...roof,width,height}};
  }
  if(shape.kind==='region')return {...d,roof:{...d.roof,regions:d.roof.regions?.map(r=>r.id===shape.id?{...r,points}:r)}};
  if(shape.kind==='source'){
    const plan=d.roofPlan!;
    const layers=plan.layers!.map((l,i)=>i!==shape.layer?l:{...l,paths:l.paths.map((p,j)=>j===shape.index?{...p,points}:p)});
    if(layers.flatMap(l=>l.paths).reduce((n,p)=>n+p.points.length,0)>16000)throw Error('The imported layers exceed 16,000 vertices.');
    return {...d,roofPlan:{...plan,layers}};
  }
  return {...d,linework:d.linework?.map(l=>l.id===shape.id?{...l,points}:l)};
}
