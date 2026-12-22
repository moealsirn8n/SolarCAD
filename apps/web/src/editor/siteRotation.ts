import type {Drawing,Point} from './model';

export const wrap=(n:number)=>+(((n%360)+360)%360).toFixed(6)%360;
// The selected edge can belong to a clockwise or counterclockwise outline.
export function wallBearing(points:Point[],index:number,north=0){
  const area2=points.reduce((sum,p,i)=>{
    const q=points[(i+1)%points.length];return sum+p.x*q.y-q.x*p.y;
  },0);
  const a=points[index],b=points[(index+1)%points.length];
  return wrap(Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+(area2<0?180:0)-north);
}
export function rotateSite(d:Drawing,angle:number):Drawing{
  // Site coordinates stay in the building's local frame. True bearings
  // advance by the turn while north moves oppositely in the plan.
  const delta=wrap(angle+(d.roof.north??0));
  if(!delta)return d;
  const rotate=<T extends {azimuth:number},>(obj:T)=>({...obj,azimuth:wrap(obj.azimuth+delta)});
  return {...d,roof:{...d.roof,north:wrap(-angle),
    loosePanelAzimuth:wrap((d.roof.loosePanelAzimuth??180)+delta),
    regions:d.roof.regions?.map(r=>r.tilt||r.kind==='Roof face'?rotate(r):r)},
    structures:d.structures?.map(rotate)};
}
