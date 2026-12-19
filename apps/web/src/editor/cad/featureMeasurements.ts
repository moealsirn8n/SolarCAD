import type {Point} from '../model';
import type {PlanItem} from './planDetection';
import {distance,traceRoof} from './planCalibration';

const delta=(a:Point,b:Point)=>({x:a.x-b.x,y:a.y-b.y});
const plus=(p:Point,v:Point,t:number)=>({x:p.x+t*v.x,y:p.y+t*v.y});
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
const normal=(a:Point)=>({x:-a.y,y:a.x});
const unit=(v:Point)=>{
  const d=Math.hypot(v.x,v.y)||1;
  return {x:v.x/d,y:v.y/d};
};
const mid=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const eps=1e-7;
type Span={a:Point;b:Point;size:number};
export type Clearance={side:number;from:Point;to:Point;gap:number;overlap:number;inward:Point};
export type FeatureField='length'|'depth'|'gap'|'height';
export type FeatureDimensions={length:Span;depth:Span;gaps:Clearance[];nearest:number;outside:boolean};

// Obstacle spans follow plan axes. For a wall, use its baseline rather than the
// page axes, including vertical interior strips whose first segment is short.
export function featureAxes(item:PlanItem){
  const {points}=item;
  let u={x:1,y:0};
  if(item.kind==='Parapet'){
    let length=0;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],len=distance(a,b);
      if(len>length+eps){
        length=len;u=unit(delta(b,a));
        if(item.edge!=null)break;
      }
    }
  }
  let v=normal(u);
  if(item.kind==='Parapet'&&points.reduce((sum,p)=>sum+dot(delta(p,points[0]),v),0)<0)v={x:-v.x,y:-v.y};
  return {u,v};
}

export function featureSpans(item:PlanItem){
  const {u,v}=featureAxes(item);
  const extents=(axis:Point)=>{
    const values=item.points.map(p=>dot(p,axis));
    return [Math.min(...values),Math.max(...values)];
  };
  const [l,r]=extents(u),[t,b]=extents(v);
  const corner={x:l*u.x+t*v.x,y:l*u.y+t*v.y};
  const end=plus(corner,u,r-l);
  return {length:{a:corner,b:end,size:r-l},depth:{a:end,b:plus(end,v,b-t),size:b-t}};
}

export function featureSize(item:PlanItem,scale:number){
  const {length,depth}=featureSpans(item);
  const cm=depth.size*scale;
  const thickness=item.kind==='Parapet'?Number(cm.toFixed(2))+' cm':(cm/100).toFixed(3)+' m';
  return (length.size*scale/100).toFixed(3)+' m × '+thickness;
}

function project(p:Point,a:Point,b:Point){
  const ab=delta(b,a);
  return plus(a,ab,Math.max(0,Math.min(1,dot(delta(p,a),ab)/(dot(ab,ab)||1))));
}

function inside(p:Point,points:Point[]){
  let yes=false;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y))yes=!yes;
  }
  return yes;
}

// Shortest distance to a finite roof edge, including endpoint projections,
// crossings and collinear runs. Prefer the middle of equal parallel spans.
function closest(points:Point[],a:Point,b:Point){
  const ab=delta(b,a),u=unit(ab),len=distance(a,b);
  let gap=Infinity,from=a,to=points[0],overlap=0;
  function consider(p:Point,q:Point,common=0){
    const d=distance(p,q);
    if(d<gap-eps||Math.abs(d-gap)<eps&&common>overlap){
      from=p;to=q;gap=d<eps?0:d;overlap=common;
    }
  }
  for(let i=0;i<points.length;i++){
    const p=points[i],q=points[(i+1)%points.length];
    const pq=delta(q,p),ap=delta(p,a),det=cross(ab,pq);
    if(Math.abs(det)>eps){
      const t=cross(ap,pq)/det,s=cross(ap,ab)/det;
      if(t>=0&&t<=1&&s>=0&&s<=1){
        const hit=plus(a,ab,t);
        consider(hit,hit);
      }
    }else{
      const x=dot(ap,u),y=dot(delta(q,a),u);
      const low=Math.max(0,Math.min(x,y)),high=Math.min(len,Math.max(x,y));
      if(high>low){
        const m=plus(a,u,(low+high)/2);
        consider(m,project(m,p,q),high-low);
      }
    }
    consider(project(p,a,b),p);
    consider(a,project(a,p,q));consider(b,project(b,p,q));
  }
  if(gap>0&&inside(a,points)){from=to=mid(a,b);gap=0;}
  return {from,to,gap,overlap};
}

export function measureFeature(item:PlanItem,roof:Point[]):FeatureDimensions{
  const winding=Math.sign(roof.reduce((sum,a,i)=>sum+cross(a,roof[(i+1)%roof.length]),0))||1;
  const gaps=roof.map((a,side)=>{
    const b=roof[(side+1)%roof.length],n=normal(unit(delta(b,a)));
    return {side,...closest(item.points,a,b),inward:{x:n.x*winding,y:n.y*winding}};
  });
  const nearest=item.edge??gaps.reduce((best,g)=>g.gap<best.gap||g.gap===best.gap&&g.overlap>best.overlap?g:best,gaps[0])?.side;
  const outside=item.edge==null&&item.points.some(p=>!inside(p,roof)&&!roof.some((a,i)=>
    distance(p,project(p,a,roof[(i+1)%roof.length]))<eps));
  return {...featureSpans(item),gaps,nearest,outside};
}

// Show nearby sides in different directions. The selector still exposes every
// side, even a short return or an edge sharing a direction with a nearer side.
export function visibleGaps(gaps:Clearance[],selected:number){
  const result:Clearance[]=[];
  const sorted=[...gaps].sort((a,b)=>Number(b.overlap>eps)-Number(a.overlap>eps)||a.gap-b.gap||b.overlap-a.overlap);
  for(const g of [gaps[selected],...sorted]){
    if(!g||result.includes(g))continue;
    if(result.some(v=>distance(v.from,g.from)<eps&&distance(v.to,g.to)<eps))continue;
    if(result.some(v=>dot(v.inward,g.inward)>.8))continue;
    result.push(g);
    if(result.length===4)break;
  }
  return result;
}

function position(points:Point[],a:Point,b:Point,g:Clearance,target:number){
  if(Math.abs(g.gap-target)<eps)return points;
  const direction=g.gap>0?unit(delta(g.to,g.from)):g.inward;
  const at=(d:number)=>points.map(p=>plus(p,direction,d));
  const trial=at(target-g.gap);
  if(Math.abs(closest(trial,a,b).gap-target)<eps)return trial;
  // A touching strip may straddle the edge or sit outside it. Translate the
  // entire footprint inward until its nearest face reaches the requested gap.
  let lo=0,hi=target+Math.max(...points.map(p=>distance(p,a)))+1;
  for(let i=0;i<45;i++){
    const d=(lo+hi)/2;
    if(closest(at(d),a,b).gap<target)lo=d;
    else hi=d;
  }
  return at(hi);
}

export function touchesRoof(points:Point[],roof:Point[]){
  return points.some(p=>inside(p,roof))||roof.some(p=>inside(p,points))||
    roof.some((p,i)=>closest(points,p,roof[(i+1)%roof.length]).gap===0);
}

export function adjustFeature(item:PlanItem,roof:Point[],scale:number,field:FeatureField,cm:number,side:number,
  page:{width:number;height:number}):{item:PlanItem}|{error:string}{
  const min=field==='gap'?0:field==='height'?1:.1;
  const max=field==='depth'&&item.kind==='Parapet'?1000:10000;
  if(!Number.isFinite(cm)||cm<min||cm>max||!(scale>0))return {error:'Enter a value from '+min+' to '+max+' cm.'};
  if(field==='height')return {item:{...item,height:cm}};
  const m=measureFeature(item,roof);
  let points:Point[];
  if(field==='gap'){
    if(!m.gaps[side])return {error:'Select a roof side first.'};
    const a=roof[side],b=roof[(side+1)%roof.length];
    points=position(item.points,a,b,m.gaps[side],cm/scale);
    if(Math.abs(closest(points,a,b).gap*scale-cm)>.001)return {error:'Cannot reach this clearance. Try another roof side.'};
  }else{
    const span=m[field],axis=unit(delta(span.b,span.a));
    if(span.size<eps)return {error:'Fix the outline before resizing.'};
    const anchor=item.kind==='Parapet'&&field==='depth'?span.a:mid(span.a,span.b);
    const factor=cm/scale/span.size;
    points=item.points.map(p=>plus(p,axis,dot(delta(p,anchor),axis)*(factor-1)));
  }
  if(item.kind==='Parapet'&&(field==='length'||field==='depth')&&
    (field==='length'?cm/scale<m.depth.size-eps:cm/scale>m.length.size+eps))
    return {error:'Wall length must be at least its thickness.'};
  if(points.some(p=>p.x<0||p.y<0||p.x>page.width||p.y>page.height)||!traceRoof(points,scale))
    return {error:'The feature would leave the page or exceed the drawing limits.'};
  if(field==='gap'&&cm>0&&!touchesRoof(points,roof))
    return {error:'That clearance would move the feature off the roof.'};
  return {item:{...item,points,edge:field==='depth'||points===item.points?item.edge:undefined}};
}
