import {earthSlots} from '../../../../api/src/drawings/passages';
import * as T from 'three';
import type {Drawing,Point} from '../model';
import {memberStart,sectionOf,slideTray,splitTray} from '../electrical/traySections';
import {axes,alignCable} from '../electrical/cableSnap';
import {slideSection,splitSection} from '../electrical/cablePaths';
import type {CableChoice} from '../electrical/CableSection';
import type {Run} from './siteWiring';

export const matches=(r:Run,c:CableChoice)=>r.id===c.id&&r.pole===c.pole&&r.link?.from===c.from;

export function projectPoint(p:T.Vector3,view:T.Camera,b:DOMRect){
  const v=p.clone().project(view);
  return new T.Vector3((1+v.x)*b.width/2,(1-v.y)*b.height/2,v.z);
}

export function traySection(run:Run,index:number){
  const s=run.shared;
  if(!s||index<s.index||index>=s.index+s.center.length-1)return;
  const section=sectionOf(s.tray,s.slot,index-s.index);
  return {tray:s.tray,section,a:s.center[section],b:s.center[section+1],slot:s.slot};
}

export function sectionEnds(run:Run,index:number){
  const tray=traySection(run,index);
  return tray?[tray.a,tray.b]:[run.sections[index],run.sections[index+1]];
}

export function sectionPath(run:Run,index:number){
  const tray=traySection(run,index);
  return (tray?run.shared?.legs[tray.section]:run.legs?.[index])??sectionEnds(run,index);
}

// Pick the nearest visible line in screen space, even for the translucent behind-panel pass.
// Leave the final cabinet approach fixed. It has a different shape on the plan.
export function pickCable(runs:Run[],view:T.Camera,b:DOMRect,e:MouseEvent,choice?:CableChoice){
  let best=14,hit:{run:Run;index:number;point:T.Vector3;t:number}|undefined;
  const x=e.clientX-b.left,y=e.clientY-b.top;
  for(const run of runs){
    const chosen=choice&&matches(run,choice);
    if(choice?.pinned&&!chosen)continue;
    const {path,link}=run;
    for(let i=0;i<path.length-(link?1:2);i++){
      const leg=traySection(run,i);
      if(run.shared&&!leg)continue;
      const line=sectionPath(run,i),first=line[0],last=line.at(-1)!;
      for(let j=1;j<line.length;j++){
        const start=line[j-1],end=line[j];
        const a=projectPoint(start,view,b),c=projectPoint(end,view,b);
        const dx=c.x-a.x,dy=c.y-a.y,length=dx*dx+dy*dy;
        if(length>9&&Math.abs(a.z)<=1&&Math.abs(c.z)<=1){
          const t=T.MathUtils.clamp(((x-a.x)*dx+(y-a.y)*dy)/length,0,1);
          const across=leg&&new T.Vector3(start.x===end.x?leg.tray.widthMm/2000:0,start.y===end.y?leg.tray.widthMm/2000:0,0);
          const reach=across?projectPoint(start.clone().add(across),view,b).distanceTo(a):0;
          const gap=Math.hypot(x-a.x-t*dx,y-a.y-t*dy)-(chosen&&choice.index===i?2:0)-Math.max(0,reach-9);
          if(gap<best){
            best=gap;
            // Recover the world-space fraction under perspective projection.
            const clip=(p:T.Vector3)=>new T.Vector4(p.x,p.y,p.z,1).applyMatrix4(view.matrixWorldInverse).applyMatrix4(view.projectionMatrix).w;
            const u=t*clip(start)/(t*clip(start)+(1-t)*clip(end));
            const point=start.clone().lerp(end,u);
            const vx=last.x-first.x,vy=last.y-first.y,total=vx*vx+vy*vy;
            const fraction=total?((point.x-first.x)*vx+(point.y-first.y)*vy)/total:u;
            hit={run,index:i,t:T.MathUtils.clamp(fraction,0,1),point};
          }
        }
      }
    }
  }
  return hit;
}

export function span(r:Run){
  if(r.link)return r.path;
  const visible=r.path.slice(0,-1),k=visible.length-1;
  visible[k]={x:visible[k].x,y:-r.sections[k].y*100};
  return visible;
}

// A purely visual approach must not introduce a new saved bend when another section moves.
export function editPath(run:Run,index:number){
  const path=run.path;
  return run.syntheticEntry&&index<path.length-3?[...path.slice(0,-2),path.at(-1)!]:path;
}

export function routeDrawing(d:Drawing,run:Run,points:Point[]){
  const {link,id,pole}=run;
  if(points.length>(link?32:64))throw Error('Remove a cable bend before adding another.');
  if(points.some(p=>!(Math.max(Math.abs(p.x),Math.abs(p.y))<=10000)))throw Error('Keep cable bends within 100 m of the origin.');
  const strings=d.strings.map(s=>{
    if(s.id!==id)return s;
    if(!link)return {...s,[pole]:points};
    return {...s,jumpers:[...s.jumpers?.filter(j=>j.from!==link.from)??[],{...link,points}]};
  });
  return {...d,strings};
}

export function breakAt(d:Drawing,run:Run,index:number,t:number){
  const points=splitSection(editPath(run,index),index,[t],span(run));
  return routeDrawing(d,run,points);
}

export function breakTrayAt(d:Drawing,run:Run,index:number,t:number){
  const leg=traySection(run,index);
  if(!leg||!run.shared)throw Error('Select the shared tray first.');
  const {next,tray,section}=splitTray(d,leg.tray,leg.section,t);
  return {next,index:memberStart(next,tray,leg.slot)+sectionOf(tray,leg.slot,section)};
}

export function prepareCableMove(d:Drawing,runs:Run[],run:Run,index:number,whole=false){
  const {link,pole,id}=run;
  const path=editPath(run,index);
  const a=path[index],b=path[index+1];
  const axis=Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
  // Physical approach depth differs from the schematic port. Use the visible span for
  // comparisons and retain the plan stub when saving the cable.
  const visible=span(run);
  const targets=axes(runs.filter(r=>(link||!r.link)&&(r.id!==id||r.pole!==pole||r.link?.from!==link?.from)).map(span));
  const leg=traySection(run,index),tray=leg?.tray;
  const name=tray?tray.name+' · '+(tray.members.length+earthSlots(d,tray.id).length)+' cables':d.strings.find(s=>s.id===id)!.name+' '+(link?'jumper':pole==='positive'?'+':'−');
  function at(delta:Point,tolerance:number,spacing:number){
    if(leg&&run.shared){
      const result=slideTray(d,leg.tray,leg.section,delta,whole);
      return {next:result.next,level:a[axis]+delta[axis],guide:undefined,snap:undefined,
        choice:{id,pole,from:link?.from,index:memberStart(result.next,result.tray,leg.slot)+sectionOf(result.tray,leg.slot,result.section)}};
    }
    const guide=alignCable(visible,index,delta,targets,tolerance,spacing);
    const level=guide?.level??((a[axis]+b[axis])/2+delta[axis]);
    const points=slideSection(path,index,delta,guide?.level);
    const next=level!==a[axis]||a[axis]!==b[axis]?routeDrawing(d,run,points):d;
    const snap=guide?{id,pole,link,path,index,targets,guides:[guide],points}:undefined;
    const moved=points.findIndex((p,i)=>p[axis]===level&&points[i+1]?.[axis]===level&&
      (axis==='x'?p.y===a.y&&points[i+1].y===b.y:p.x===a.x&&points[i+1].x===b.x));
    return {guide,next,level,snap,choice:{id,pole,from:link?.from,index:moved<0?index:moved+1}};
  }
  return {name,axis,at,tray,whole:whole||!tray?.bends?.length};
}
