import {turn} from '../../../../api/src/drawings/rotation';
import type {Point} from '../model';

export type DragLine={straight?:'x'|'y'};
const zero={x:0,y:0};
export const screenAngle=(m:DOMMatrix)=>Math.atan2(m.b,m.a)*180/Math.PI;

// Choose once per Ctrl hold. Snap the distance on the visible axis before
// converting back to model coordinates, so rounding cannot introduce drift.
export function straightDelta(line:DragLine,delta:Point,held:boolean,round=(n:number)=>n,angle=0,threshold=0){
  if(!held){
    line.straight=undefined;
    return {x:round(delta.x),y:round(delta.y)};
  }
  const v=angle?turn(delta,zero,angle):delta;
  const axis=line.straight??(Math.abs(v.x)>=Math.abs(v.y)?'x':'y');
  if(Math.abs(v[axis])>threshold)line.straight=axis;
  const amount=round(v[axis]);
  const by=axis==='x'?{x:amount,y:0}:{x:0,y:amount};
  return angle?turn(by,zero,-angle):by;
}
