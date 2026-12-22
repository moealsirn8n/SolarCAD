import {conflict,mainOutline,placementIssue,supportFace} from '../../../../api/src/drawings/geometry';
import {cabinets,invalidDistanceLock} from '../../../../api/src/drawings/plan-geometry';
import {intersects,localRoof,oriented,turn} from '../../../../api/src/drawings/rotation';
import {SpatialIndex} from '../../../../api/src/drawings/spatial';
import {checkEdit} from '../cad/cad';
import {corners,panelShapes} from '../cad/levels';
import {repairPanelGrid} from '../layout/panelOverlap';
import {prepareObjectMove,type Drawing,type LayoutCheck,type Point} from '../model';
import {cableChecks} from './siteChecks';

export const canSuggest=(item:LayoutCheck)=>['overlap','step','exclusion','boundary'].includes(item.kind);
const zero={x:0,y:0};
const length=(p:Point)=>Math.hypot(p.x,p.y);
const add=(a:Point,b:Point)=>({x:a.x+b.x,y:a.y+b.y});
const roofId=(d:Drawing,p:Point)=>supportFace(d.roof,p)?.id??'deck';
type Shape=ReturnType<typeof panelShapes>[number];
type Options={range:number;extra:number};

// Use the panel's axes, so gaps remain perpendicular after turning the villa.
export function wallClearance(d:Drawing,item:LayoutCheck){
  if(!item.reference)return;
  const s=panelShapes(d).find(q=>q.p.id===item.ids[0]);
  if(!s)return;
  const roof=localRoof(d.roof,s.host);
  const wall=roof.regions?.find(r=>r.id===item.reference&&r.kind==='Parapet');
  if(!wall)return;
  const gap=()=>{
    if(conflict({...roof,regions:[{...wall,margin:0}]},s.rect))return 0;
    const rect=corners(s.rect);
    const near=(path:Point[],points:Point[])=>Math.min(...path.map((a,i)=>{
      const b=path[(i+1)%path.length],dx=b.x-a.x,dy=b.y-a.y;
      return Math.min(...points.map(p=>{
        const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
        return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
      }));
    }));
    return Math.min(near(wall.points,rect),near(rect,wall.points));
  };
  return {name:wall.name,margin:wall.margin,gap:gap()};
}

function unit(d:Drawing,id:string){
  // A frame or group always moves together, even when panel editing is unlocked.
  const ids=new Set([id]),groups=new Set<string>();
  const byGroup=new Map<string,string[]>(),byFrame=new Map<string,string[]>();
  for(const p of d.panels){
    if(p.group){if(!byGroup.has(p.group))byGroup.set(p.group,[]);byGroup.get(p.group)!.push(p.id);}
    if(p.structureId){if(!byFrame.has(p.structureId))byFrame.set(p.structureId,[]);byFrame.get(p.structureId)!.push(p.id);}
  }
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  for(const key of ids){
    const p=panels.get(key);
    if(p?.structureId)ids.add(p.structureId);
    if(p?.group&&!groups.has(p.group)){
      groups.add(p.group);
      for(const member of byGroup.get(p.group)!)ids.add(member);
    }
    for(const member of byFrame.get(key)??[])ids.add(member);
  }
  if(d.panels.some(p=>ids.has(p.id)&&(p.locked||d.layers?.some(l=>l.id===p.layer&&l.hidden)))||
    d.structures?.some(s=>ids.has(s.id)&&s.positionLocked))throw Error('Unlock or show the whole group first.');
  if(d.dimensions?.some(m=>m.lockedCm!=null&&m.anchors.some(a=>a.target&&ids.has(a.target))))
    throw Error('A locked dimension holds this selection.');
  return ids;
}

function stationary(d:Drawing,shapes:Shape[],ids:Set<string>){
  return new SpatialIndex([
    ...shapes.filter(s=>!ids.has(s.p.id)).map(s=>oriented(s.rect,s.host)),
    ...d.inverters.map(i=>oriented({...i,w:100,h:96})),...cabinets(d).map(b=>oriented(b))
  ]);
}

function translate(d:Drawing,shapes:Shape[],ids:Set<string>,options:Options){
  const occupied=stationary(d,shapes,ids);
  const members=shapes.filter(s=>ids.has(s.p.id));
  const frames=d.structures?.filter(f=>ids.has(f.id))??[];
  const bodies=[
    ...frames.map(f=>({rect:f,host:f})),
    ...members.map(s=>({rect:s.rect,host:s.host}))
  ];
  if(!bodies.length)throw Error('The selection has changed.');
  const trials=bodies.map(({rect,host})=>{
    const roof=localRoof(d.roof,host),body=oriented(rect,host);
    const level=roofId(d,body.c);
    const zone=conflict(roof,rect);
    const extra=zone&&options.extra?{...zone,margin:zone.margin+options.extra}:undefined;
    return (delta:Point)=>{
      const c=add(body.c,delta);
      if(roofId(d,c)!==level)return false;
      const local=turn(delta,zero,-(host.rotationDeg??0));
      const r={...rect,...add(rect,local)};
      if(placementIssue(roof,r)||extra&&conflict({...roof,regions:[extra]},r))return false;
      const box={...body,...add(body,delta),c};
      return !occupied.some(box,q=>intersects(box,q));
    };
  });
  // Search along edge normals as well as the panel axes. Refine the first
  // feasible interval on each ray, then choose the shortest tested offset.
  const directions=new Map<number,Point>();
  function axes(p:Point){
    const size=length(p);
    if(size<1e-6)return;
    for(let i=0;i<4;i++){
      const v=turn({x:p.x/size,y:p.y/size},zero,i*90);
      directions.set(Math.round(Math.atan2(v.y,v.x)*10000),v);
    }
  }
  for(const {rect,host} of bodies)axes(oriented(rect,host).u);
  for(const path of [mainOutline(d.roof),...d.roof.regions?.map(r=>r.points)??[],...d.roof.exclusions??[]]){
    path.forEach((p,i)=>{
      const q=path[(i+1)%path.length];
      if(directions.size<96)axes({x:q.x-p.x,y:q.y-p.y});
    });
  }
  axes({x:1,y:1});
  let best:Point|undefined;
  const step=Math.max(1,options.range/100);
  for(const dir of directions.values()){
    const at=(distance:number)=>({x:dir.x*distance,y:dir.y*distance});
    const max=best?length(best):options.range;
    for(let low=0;low<max;low+=step){
      let hi=Math.min(max,low+step);
      if(!trials.every(test=>test(at(hi))))continue;
      for(let n=0;n<14;n++){
        const mid=(low+hi)/2;
        if(trials.every(test=>test(at(mid))))hi=mid;else low=mid;
      }
      if(!best||hi<max-1e-4)best=at(hi);
      break;
    }
  }
  if(!best)throw Error('No clear position found within '+options.range+' cm on this level. Adjust manually.');
  return prepareObjectMove(d,[...ids],false).at(best);
}

function solved(d:Drawing,shapes:Shape[],item:LayoutCheck){
  const [a,b]=item.ids.map(id=>shapes.find(s=>s.p.id===id));
  if(item.kind==='overlap')return !!a&&!!b&&!intersects(oriented(a.rect,a.host),oriented(b.rect,b.host));
  if(a)return !placementIssue(localRoof(d.roof,a.host),a.rect);
  const frame=d.structures?.find(f=>f.id===item.ids[0]);
  return !!frame&&!placementIssue(localRoof(d.roof,frame),frame);
}

function proposeOne(d:Drawing,item:LayoutCheck,options:Options){
  const shapes=panelShapes(d);
  if(solved(d,shapes,item))return d;
  const [a,b]=item.ids.map(id=>shapes.find(s=>s.p.id===id));
  const shared=a?.frame&&a.frame===b?.frame?a.frame:undefined;
  let reason='No correction found.';
  for(const id of item.ids){
    try{
      const ids=unit(d,id);
      if(shared&&shapes.some(s=>s.frame===shared&&s.p.group))throw Error('Use panel spacing to adjust this grouped frame.');
      const next=shared?repairPanelGrid(d,new Set([shared.id])):translate(d,shapes,ids,options);
      checkEdit(d,next);
      if(invalidDistanceLock(next))throw Error('A locked dimension would change.');
      const after=panelShapes(next);
      if(!solved(next,after,item))throw Error('Adjust the spacing within this group manually.');
      if(shared){
        const f=next.structures!.find(f=>f.id===shared.id)!;
        const occupied=stationary(d,shapes,ids);
        if(placementIssue(localRoof(d.roof,f),f)||after.some((s,i)=>{
          if(s.frame!==f)return false;
          const box=oriented(s.rect,s.host);
          return shapes[i].level!==s.level||Math.hypot(s.p.x-shapes[i].p.x,s.p.y-shapes[i].p.y)>options.range||
            occupied.some(box,q=>intersects(box,q));
        }))
          throw Error('The repaired grid would exceed the allowed move or roof area.');
      }
      const old=cableChecks(d);
      if(cableChecks(next).some(c=>!old.some(o=>c.ids[0]===o.ids[0]&&c.reference===o.reference&&c.cable===o.cable)))
        throw Error('Moving this group would route a cable through an obstacle.');
      return next;
    }catch(error){reason=(error as Error).message;}
    if(shared)break;
  }
  throw Error(reason);
}

export function* correctionSteps(d:Drawing,items:LayoutCheck[],options:Options){
  let next=d;
  const skipped:string[]=[];
  for(const item of items.filter(canSuggest)){
    try{
      if(!(options.range>=1&&options.range<=1000&&options.extra>=0&&options.extra<=1000))throw Error('Check the search range and clearance.');
      next=proposeOne(next,item,options);
    }catch(error){skipped.push(item.text+' '+(error as Error).message);}
    yield;
  }
  const before=panelShapes(d),after=panelShapes(next);
  const moves=after.flatMap((s,i)=>{
    if(s.p===before[i].p&&s.frame===before[i].frame)return [];
    const a=before[i].points[0],b=s.points[0],cm=Math.hypot(b.x-a.x,b.y-a.y);
    if(cm<1e-7)return [];
    return [{id:s.p.id,name:'Module '+(i+1),cm,from:before[i].points,to:s.points}];
  });
  return {next,skipped,moves};
}

export function corrections(d:Drawing,items:LayoutCheck[],options:Options){
  const steps=correctionSteps(d,items,options);
  let result=steps.next();
  while(!result.done)result=steps.next();
  return result.value;
}
