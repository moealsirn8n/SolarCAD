import {mainOutline} from '../../../../api/src/drawings/geometry';
import {buildScene} from '../../../../api/src/drawings/solar';
import {routeLength,siteRuns} from '../studies/siteWiring';
import type {Drawing,Point} from '../model';
import {poles} from './wiring';
import {cardLead} from './inverterCard';
import {trayFor,candidates,setTray,trayKey} from './trays';
import {withSpec,cableSpec} from './cableSpecs';
import {obstacleHits} from '../validation/siteChecks';

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function closest(outline:Point[],p:Point){
  return outline.map((a,i)=>{
    const b=outline[(i+1)%outline.length],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    const q={x:a.x+t*dx,y:a.y+t*dy};
    return {q,i,t,d:distance(p,q)};
  }).sort((a,b)=>a.d-b.d)[0];
}
// Follow the shorter walk between two projections on a closed, possibly concave perimeter.
export function perimeter(outline:Point[],from:Point,to:Point){
  const a=closest(outline,from),b=closest(outline,to);
  function walk(start:typeof a,end:typeof a){
    const path=[start.q];
    const n=(end.i-start.i+outline.length)%outline.length||Number(end.t<start.t)*outline.length;
    for(let j=1;j<=n;j++)path.push(outline[(start.i+j)%outline.length]);
    path.push(end.q);
    return path.filter((p,i)=>!i||distance(p,path[i-1])>.01);
  }
  const length=(pts:Point[])=>pts.slice(1).reduce((sum,p,i)=>sum+distance(pts[i],p),0);
  return [walk(a,b),walk(b,a).reverse()].sort((u,v)=>length(u)-length(v))[0];
}
export function routeChoices(d:Drawing,ids:string[],replace:boolean){
  const outline=mainOutline(d.roof),scene=buildScene(d);
  const free=(id:string,pole:typeof poles[number])=>{
    const s=d.strings.find(s=>s.id===id);
    return ids.includes(id)&&s?.inverter&&!s.combiner&&!trayFor(d,{stringId:id,pole})&&(replace||!s[pole]?.length);
  };
  function measure(label:string,next:Drawing){
    const crossings:import('../studies/passages').Crossing[]=[];
    const runs=siteRuns(next,scene,'',crossings).filter(x=>ids.includes(x.id)&&!x.link);
    let bends=0,metres=0,drops=0;
    for(const r of runs){
      metres+=routeLength(r.points);
      if(r.drop)drops++;
      const points=r.points.filter((v,i)=>!i||v.distanceTo(r.points[i-1])>.001);
      for(let i=2;i<points.length;i++){
        const a=points[i-1].clone().sub(points[i-2]),b=points[i].clone().sub(points[i-1]);
        if(a.angleTo(b)>.01)bends++;
      }
    }
    const obstacles=obstacleHits(scene.solids,runs).map(hit=>hit.obstacle.name);
    return {label,next,metres,bends,drops,obstacles,count:runs.length,crossings:crossings.filter(c=>ids.includes(c.run.id)).length,
      material:metres*(1+(d.installationSlack?.dc??0)/100),paths:runs.map(r=>r.plan)};
  }
  const options=[measure('Keep routes',d)],warnings:string[]=[];
  const walls=d.roof.regions?.filter(r=>r.kind==='Parapet')??[];
  const variants=['Right angles','Roof edge'];
  if(walls.length)variants.push('Along wall');
  for(const option of variants){
    let edits=0;
    const strings=d.strings.map(s=>{
      let next=s;
      for(const pole of poles){
        if(!free(s.id,pole))continue;
        const path=cardLead(d,s,pole);
        if(path.length<2)continue;
        const a=path[0],b=path.at(-1)!;
        let via=[{x:b.x,y:a.y}];
        if(option==='Roof edge')via=perimeter(outline,a,b);
        if(option==='Along wall'){
          const support=d.inverters.find(i=>i.id===s.inverter)?.wallMount?.wallId;
          const wall=walls.find(r=>r.id===support)??walls.map(r=>({r,score:closest(r.points,a).d+closest(r.points,b).d}))
            .sort((u,v)=>u.score-v.score)[0].r;
          via=perimeter(wall.points,a,b);
        }
        if(via.length>64||via.some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))>10000)){
          warnings.push(s.name+' · '+option+' exceeds drawing limits. Kept original route.');continue;
        }
        next={...next,[pole]:via};edits++;
      }
      return next;
    });
    if(edits)options.push(measure(option,{...d,strings}));
  }
  const trays=d.cableTrays??[];
  if(trays.length){
    const all=candidates(d),add=all.filter(c=>!c.from&&free(c.stringId,c.pole));
    for(const t of trays.slice(0,10)){
      if(!add.length)break;
      const keep=all.filter(c=>t.members.some(m=>trayKey(m)===trayKey(c)));
      if(keep.length!==t.members.length)continue;
      try{options.push(measure('Tray · '+t.name,setTray(d,t,[...keep,...add])));}
      catch(e){warnings.push(t.name+' · '+(e as Error).message);}
    }
  }
  return {options,warnings:[...new Set(warnings)]};
}
export function batchCables(d:Drawing,ids:string[],area:number,color:string){
  let next=d;
  if(area||color)for(const id of ids)for(const pole of poles){
    const key=id+'/'+pole,old=cableSpec(d,key);
    next=withSpec(next,{...old,key,area:area||old?.area,color:color||old?.color});
  }
  return next;
}
