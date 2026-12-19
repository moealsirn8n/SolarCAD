import {resolve} from '../../../../../api/src/drawings/plan-geometry';
import {simplePolygon} from '../../../../../api/src/drawings/geometry';
import {prepareObjectMove,uid,type Dimension,type Drawing,type Structure} from '../../model';
import {measureGaps,checkFramePlacement} from '../../layout/spacing';
import {length} from './geometry';

export function saveDimension(d:Drawing,m:Dimension){
  const {pts,broken}=resolve(d,m);
  if(broken)throw Error('Pick new endpoints for the broken anchors.');
  if(pts.some((p,i)=>!(Math.max(Math.abs(p.x),Math.abs(p.y))<=10000)||i&&length(pts[i-1],p)<.00001&&m.axis==null))
    throw Error('Use distinct points within the drawing limits.');
  if(m.kind==='Area'&&!simplePolygon(pts))throw Error('Check the area outline for crossing edges.');
  const dimensions=d.dimensions??[];
  if(dimensions.some(v=>v.id===m.id))return {...d,dimensions:dimensions.map(v=>v.id===m.id?m:v)};
  if(dimensions.length>=100)throw Error('Keep up to 100 dimensions per drawing.');
  return {...d,dimensions:[...dimensions,m]};
}

export function setLength(d:Drawing,m:Dimension,cm:number){
  if(m.lockedCm!=null)throw Error('Unlock this dimension first.');
  const {dist,pts:[a,b],broken}=resolve(d,m);
  if(broken||m.kind!=='Distance'||!(cm>0&&cm<=30000)||!dist)throw Error('Check the distance and its endpoints.');
  const by={x:m.axis==='y'?0:(b.x-a.x)*(cm/dist-1),y:m.axis==='x'?0:(b.y-a.y)*(cm/dist-1)};
  const [start,end]=m.anchors;
  if(end.vertex===undefined){
    return saveDimension(d,{...m,anchors:[start,{x:end.x+by.x,y:end.y+by.y}]});
  }
  if(!end.target||end.target===start.target)throw Error('The end belongs to the roof or the same object. Pick a free endpoint or edit the object.');
  const motion=prepareObjectMove(d,[end.target]);
  if(motion.fixed||start.target&&motion.moving.has(start.target))throw Error('The endpoints are linked or fixed. Unlock them first.');
  const next=motion.at(by);
  checkFramePlacement(next,motion.moving);
  if(Math.abs(resolve(next,m).dist-cm)>.00001)throw Error('The endpoint could not move to this distance.');
  return next;
}

export function toggleDistance(d:Drawing,m:Dimension){
  if(m.lockedCm!=null)return saveDimension(d,{...m,lockedCm:undefined});
  const [a,b]=m.anchors;
  if(m.kind!=='Distance'||a.vertex==null||b.vertex==null||a.target===b.target)
    throw Error('Snap both endpoints to corners or midpoints of different objects.');
  return saveDimension(d,{...m,lockedCm:resolve(d,m).dist});
}

// The two reference corners track the facing edges even after a frame resize.
export function gapLock(d:Drawing,a:Structure,b:Structure){
  const existing=d.dimensions?.find(m=>m.lockedCm!=null&&m.axis&&m.anchors.some(p=>p.target===a.id)&&m.anchors.some(p=>p.target===b.id));
  if(existing)return {label:'Unlock gap',run:()=>({...d,dimensions:d.dimensions?.filter(m=>m!==existing)})};
  const gap=measureGaps(d,a).find(g=>g.frame&&g.target===b.id);
  if(!gap)return;
  const axis=gap.side==='Left'||gap.side==='Right'?'x':'y';
  const [first,last]=a[axis]<b[axis]?[a,b]:[b,a];
  const make=(s:Structure,vertex:number)=>({x:s.x+(vertex===1?s.w:0),y:s.y+(vertex===3?s.h:0),target:s.id,vertex});
  return {label:'Lock gap',run:()=>saveDimension(d,{id:uid(),kind:'Distance',axis,lockedCm:gap.distance,
    anchors:[make(first,axis==='x'?1:3),make(last,0)]})};
}
