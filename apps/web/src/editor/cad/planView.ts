import {mainOutline} from '../../../../api/src/drawings/geometry';
import type {Drawing} from '../model';

// The camera rolls around the view centre. All editing still uses drawing coordinates.
export function planMatrix(svg:SVGSVGElement){
  return (svg.querySelector<SVGGElement>(':scope > [data-plan-view]')??svg).getScreenCTM()!;
}

export function sheetAngle(d:Drawing){
  const plan=d.roofPlan;
  if(plan){
    if(plan.png)return plan.imageRotationDeg??0;
    if(plan.cadRotationDeg)return plan.cadRotationDeg;
  }
  const outline=mainOutline(d.roof);
  let longest=0,angle=0;
  outline.forEach((p,i)=>{
    const q=outline[(i+1)%outline.length],length=Math.hypot(q.x-p.x,q.y-p.y);
    if(length<=longest)return;
    longest=length;
    angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI;
  });
  return angle-Math.round(angle/90)*90;
}
