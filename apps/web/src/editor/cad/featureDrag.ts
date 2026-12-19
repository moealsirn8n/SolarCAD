import type {Point} from '../model';
import type {PlanItem} from './planDetection';
import {featureAxes,featureSpans,touchesRoof} from './featureMeasurements';
import {traceRoof} from './planCalibration';

export type Grip='move'|'n'|'e'|'s'|'w'|'nw'|'ne'|'se'|'sw';
export type FeaturePreview={item:PlanItem;grip:Grip;error?:string};
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;

export function featureFrame(item:PlanItem){
  const {length,depth}=featureSpans(item);
  const {u,v}=featureAxes(item);
  return {origin:length.a,w:length.size,h:depth.size,u,v};
}

// Re-evaluate from the original footprint on every frame. Opposite sides
// remain fixed, even when the grip is drawn outside a very thin wall.
export function dragFeature(item:PlanItem,grip:Grip,delta:Point,scale:number,
  page:{width:number;height:number},roof:Point[]):FeaturePreview{
  const fail=(error:string)=>({item,grip,error});
  const wall=item.kind==='Parapet';
  let points:Point[],edge:number|undefined;
  if(grip==='move'){
    if(!delta.x&&!delta.y)return {item,grip};
    points=item.points.map(p=>({x:p.x+delta.x,y:p.y+delta.y}));
  }else{
    const {origin,u,v,w,h}=featureFrame(item);
    const left=grip.includes('w'),top=grip.includes('n');
    const dx=left||grip.includes('e')?dot(delta,u):0;
    const dy=top||grip.includes('s')?dot(delta,v):0;
    if(Math.abs(dx)+Math.abs(dy)<1e-8)return {item,grip};
    const width=w+(left?-dx:dx),height=h+(top?-dy:dy);
    if(w<=0||h<=0||Math.min(width,height)*scale<.1)return fail('Keep both dimensions above 1 mm.');
    if(wall&&(height*scale>1000||height>width+1e-7))return fail('Keep thickness within the wall length and 10 m limit.');
    points=item.points.map(p=>{
      const relative={x:p.x-origin.x,y:p.y-origin.y};
      const x=dot(relative,u)/w,y=dot(relative,v)/h;
      const du=dx*(left?1-x:x),dv=dy*(top?1-y:y);
      return {x:p.x+du*u.x+dv*v.x,y:p.y+du*u.y+dv*v.y};
    });
    // Only resizing the outside face preserves the roof-side baseline.
    if(grip==='s')edge=item.edge;
  }
  if(points.some(p=>p.x<0||p.y<0||p.x>page.width||p.y>page.height)||!traceRoof(points,scale))
    return fail('Keep the outline within the page and drawing limits.');
  const changed={...item,points,edge};
  if(roof.length>=3&&!touchesRoof(points,roof))return {item:changed,grip,error:'Keep the feature on the roof.'};
  return {item:changed,grip};
}
