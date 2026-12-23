import {BadRequestException} from '@nestjs/common';
import {buildScene,dot,shade,solarPosition,type Scene} from '../solar';
import type {LayoutReview,Options,Slot,SunSite} from '../layout-types';
import type {Alternative,Doc} from './optimize';
import {placement} from './placement';

// A geometric comparison under the same local sun positions, independent of the annual weather model.
export async function exposureStudy(d:Doc,site:SunSite,cancel:()=>boolean){
  const original=buildScene(d);
  const rays=['03','06','09','12'].flatMap(month=>[9,12,15].map(hour=>
    solarPosition(site,site.year+'-'+month+'-21',hour*60,original.north)))
    .filter(s=>s.valid&&s.direction.z>0).map(s=>s.direction);
  if(!rays.length)throw new BadRequestException('No daylight at the sample times. Check site coordinates and time zone.');
  async function sample(scene:Scene){
    const potential=new Float64Array(scene.panels.length),blocked=new Float64Array(scene.panels.length);
    for(const ray of rays){
      await new Promise<void>(resolve=>setImmediate(resolve));
      if(cancel())throw new Error('Cancelled');
      const fractions=shade(scene,ray,true,3);
      for(const [i,p] of scene.panels.entries()){
        const light=Math.max(0,dot(ray,p.normal))*p.watts;
        potential[i]+=light;
        blocked[i]+=light*fractions[i];
      }
    }
    const ratio=(lost:number,light:number)=>light?100*lost/light:0;
    const percent=scene.panels.map((_,i)=>ratio(blocked[i],potential[i]));
    const score=scene.panels.map((_,i)=>(potential[i]-blocked[i])/rays.length);
    function mean(from:number,to:number){
      let sum=0,loss=0;
      for(let i=from;i<to;i++){sum+=potential[i];loss+=blocked[i];}
      return ratio(loss,sum);
    }
    return {percent,score,mean,total:score.reduce((a,b)=>a+b,0)};
  }
  const n=d.panels.length,base=await sample(original);
  const distance=(s:Slot)=>original.inverters.length?Math.min(...original.inverters.map(v=>
    Math.hypot((s.x+s.w/2)/100-v.center.x,(s.y+s.h/2)/100+v.center.y))):0;
  return async function review(pattern:Slot[],o:Options,alt?:Alternative){
    let id=0;
    async function run(slots:Slot[]){
      const {panels,structures,order}=placement(d,{options:o,slots},alt,()=>('trial-'+id++));
      const scene=slots.length?buildScene({...d,panels:d.panels.concat(panels),structures:[...d.structures??[],...structures]}):original;
      const result=slots.length?await sample(scene):base;
      const values=slots.map(slot=>{
        const i=n+order.get(slot)!;
        return {slot,shade:result.percent[i],score:result.score[i],distance:distance(slot)};
      });
      return {values,result};
    }
    let slots=pattern,measured=await run(pattern);
    const skipped:Slot[]=[];
    if(o.objective==='Shade-aware'){
      const available=measured.values.filter(v=>{
        if(v.shade<=(o.maxShade??25)+1e-9&&v.score>0)return true;
        skipped.push(v.slot);return false;
      });
      if(o.target&&available.length>o.target){
        available.sort((a,b)=>b.score-a.score||a.distance-b.distance);
        available.length=o.target;
      }
      if(available.length!==pattern.length){
        const keep=new Set(available.map(v=>v.slot));
        slots=pattern.filter(v=>keep.has(v));
        // Removing modules also removes their shadows on retained and existing rows.
        measured=await run(slots);
      }
    }
    const {values,result}=measured;
    const review:LayoutReview={samples:rays.length,existing:result.percent.slice(0,n),added:values.map(v=>v.shade),skipped,
      before:base.mean(0,n),after:result.mean(0,n),addedShade:result.mean(n,n+slots.length),
      gain:result.total-base.total,distance:slots.length&&original.inverters.length?values.reduce((a,b)=>a+b.distance,0)/slots.length:undefined};
    return {slots,review};
  };
}
