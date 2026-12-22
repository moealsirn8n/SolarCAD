import {mainOutline} from '../../../../api/src/drawings/geometry';
import type {Drawing,Structure} from '../model';

export const normalize=(n:number)=>(n%360+360)%360;

export function rotateFrame(d:Drawing,s:Structure,angle:number):Drawing{
  const rotationDeg=normalize(angle);
  return {...d,structures:d.structures?.map(f=>f.id!==s.id?f:
    {...f,rotationDeg,azimuth:normalize(f.azimuth+rotationDeg-(s.rotationDeg??0))})};
}

// A wall defines an axis. Choose the parallel orientation nearest the user's angle.
export function wallAxes(d:Drawing,s:Structure){
  return [...(d.roof.regions??[]).filter(r=>r.kind==='Parapet'||r.kind==='Obstacle'||r.kind==='Roof face'),
    {id:'deck',name:'Main roof',points:mainOutline(d.roof)}]
    .flatMap(r=>r.points.map((p,i)=>{
      const q=r.points[(i+1)%r.points.length];
      const axis=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI-(s.h>s.w?90:0);
      return {id:r.id,name:r.name,i,p,q,length:Math.hypot(q.x-p.x,q.y-p.y),
        nearest:(angle:number)=>axis+180*Math.round((angle-axis)/180)};
    })).filter(edge=>edge.length>0);
}
export function snapTurn(angle:number,axes:ReturnType<typeof wallAxes>,free:boolean){
  let edge:typeof axes[number]|undefined;
  if(!free)for(const candidate of axes){
    const delta=Math.abs(angle-candidate.nearest(angle));
    const best=edge?Math.abs(angle-edge.nearest(angle)):Infinity;
    if(delta<=4&&(delta<best-1e-8||Math.abs(delta-best)<1e-8&&candidate.length>(edge?.length??0)))edge=candidate;
  }
  return {angle:normalize(edge?edge.nearest(angle):Math.round(angle*100)/100),edge};
}
