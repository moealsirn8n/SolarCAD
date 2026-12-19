import type {Point} from '../model';
import {distance,traceRoof} from './planCalibration';
import {unitCm,type Dimension} from './planDimensions';

type Page={width:number;height:number};
type Adjustment={roof:Point[];error?:never}|{roof?:never;error:string};

// Work in page coordinates so the background, obstacles and scale stay fixed.
// At a right angle, carry the adjoining straight run to keep rectangles square.
// For oblique corners only the chosen endpoint moves along the measured side.
export function resizeRoofSide(points:Point[],index:number,cm:number,scale:number,moveStart:boolean,page:Page):Adjustment{
  const n=points.length;
  if(!Number.isFinite(cm)||cm<.1||!(scale>0)||n<3||!points[index])return {error:'Enter a positive length of at least 1 mm.'};
  const step=moveStart?-1:1;
  const at=(k:number)=>(index+(moveStart?1:0)+step*k+n)%n;
  const a=points[at(0)],b=points[at(1)],length=distance(a,b);
  if(!length)return {error:'Separate the corners of this side first.'};
  const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
  const delta=cm/scale-length;
  const roof=points.slice();
  const translate=(p:Point)=>({x:p.x+ux*delta,y:p.y+uy*delta});
  roof[at(1)]=translate(b);
  let last=1;
  for(let k=2;k<n;k++){
    const p=points[at(k)],dx=p.x-b.x,dy=p.y-b.y;
    if(Math.abs(ux*dx+uy*dy)>1e-7*Math.hypot(dx,dy))break;
    roof[at(k)]=translate(p);
    last=k;
  }
  const j=at(last),q=points[at(last+1)];
  const before=points[j],after=roof[j];
  if((q.x-before.x)*(q.x-after.x)+(q.y-before.y)*(q.y-after.y)<=0)
    return {error:'This would collapse or reverse a neighbouring side. Try moving the other end.'};
  if(roof.some(p=>p.x<0||p.y<0||p.x>page.width||p.y>page.height))
    return {error:'This extends beyond the plan. Try moving the other end.'};
  if(!traceRoof(roof,scale))return {error:'This would cross edges, collapse a side or exceed the 100 m drawing limit.'};
  return {roof};
}

// Only suggest a printed dimension when both extension lines align with this
// edge, on the same side and close to it. Plot-wide labels stay separate.
export function sideDimension(a:Point,b:Point,scale:number,lines:Dimension[]){
  const length=distance(a,b);
  if(!length||!scale)return;
  const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
  const along=(p:Point)=>(p.x-a.x)*ux+(p.y-a.y)*uy;
  const offset=(p:Point)=>(p.y-a.y)*ux-(p.x-a.x)*uy;
  let best=Infinity,match:number|undefined;
  for(const line of lines){
    const cm=line.value*unitCm[line.unit];
    const start=along(line.a),end=along(line.b);
    const miss=Math.max(Math.abs(Math.min(start,end)),Math.abs(Math.max(start,end)-length));
    const d1=offset(line.a),d2=offset(line.b),gap=Math.max(Math.abs(d1),Math.abs(d2));
    if(miss>Math.max(3,length*.015)||Math.abs(d1-d2)>Math.max(2,length*.015))continue;
    if(gap*scale>Math.min(250,length*scale*.4)||Math.abs(cm-length*scale)>cm*.02)continue;
    const score=miss*3+gap;
    if(score<best){best=score;match=cm;}
  }
  return match;
}
