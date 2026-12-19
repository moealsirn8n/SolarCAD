import type {CableTray,Drawing,Point} from '../model';
import {routeFor} from './cablePaths';
import {lane,moveTray,same,setTray,trayPoints} from './trays';

export const sectionCount=(t:CableTray)=>(t.bends?.length??0)+1;
export const sectionLength=(p:Point,q:Point)=>Math.hypot(q.x-p.x,q.y-p.y);
export const trayLength=(path:Point[])=>path.slice(1).reduce((sum,q,i)=>sum+sectionLength(path[i],q),0);

// Tray sections are numbered from A to B, even when a cable traverses B to A.
export function sectionOf(t:CableTray,slot:number,index:number){
  return t.members[slot].reverse?sectionCount(t)-1-index:index;
}
export function laneStart(t:CableTray,slot:number,path:Point[]){
  const route=lane(t,slot);
  // Panel links may have collapsed coincident approach points.
  return path.findIndex((p,i)=>same(p,route[0])&&route.every((q,k)=>same(q,path[i+k])));
}

export function memberStart(d:Drawing,t:CableTray,slot:number){
  const m=t.members[slot];
  if(m.from){
    const s=d.strings.find(r=>r.id===m.stringId);
    const a=d.panels.find(p=>p.id===m.from),b=d.panels.find(p=>p.id===m.to);
    if(s&&a&&b){
      const start=laneStart(t,slot,routeFor(s,a,b,s.panels.indexOf(a.id)));
      if(start>=0)return start;
    }
  }
  return m.at+1;
}

function replace(d:Drawing,t:CableTray,path:Point[],section:number){
  const bends=path.slice(1,-1);
  const tray={...t,a:path[0],b:path.at(-1)!,bends:bends.length?bends:undefined};
  return {next:setTray(d,tray),section,tray};
}

export function splitTray(d:Drawing,t:CableTray,i:number,fraction=.5){
  const path=trayPoints(t),a=path[i],b=path[i+1];
  if(!a||!b||fraction<=0||fraction>=1)throw Error('Choose a point inside a tray section.');
  path.splice(i+1,0,{x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction});
  return replace(d,t,path,i);
}

// Keep a straight split until one side is pulled away. Insert a new perpendicular
// connector there, or extend the existing one at a right-angle corner.
export function slideTray(d:Drawing,t:CableTray,i:number,delta:Point,whole=false){
  const path=trayPoints(t),a=path[i],b=path[i+1];
  if(!a||!b)throw Error('Select a tray section first.');
  if(whole||path.length===2){
    const next=moveTray(d,t,delta);
    return {next,section:i,tray:next.cableTrays!.find(v=>v.id===t.id)!};
  }
  const axis=a.y===b.y?'y':'x';
  if(!delta[axis])return {next:d,section:i,tray:t};
  const level=a[axis]+delta[axis];
  const before=path.slice(0,i),after=path.slice(i+2);
  if(before.at(-1)?.[axis]===a[axis])before.push(a);
  if(after[0]?.[axis]===b[axis])after.unshift(b);
  return replace(d,t,[...before,{...a,[axis]:level},{...b,[axis]:level},...after],before.length);
}

export function bypassTray(d:Drawing,t:CableTray,i:number){
  const path=trayPoints(t),a=path[i],b=path[i+1];
  const axis=a.y===b.y?'y':'x';
  const step=Math.max(40,t.widthMm/10+10);
  const at=(f:number)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
  const start=at(1/3),end=at(2/3);
  path.splice(i+1,0,start,{...start,[axis]:a[axis]+step},{...end,[axis]:a[axis]+step},end);
  return replace(d,t,path,i+2);
}

export function removeTrayBend(d:Drawing,t:CableTray,i:number){
  const path=trayPoints(t),k=Math.min(i+1,path.length-2);
  if(!k)throw Error('The tray is already straight.');
  const a=path[k-1],b=path[k],c=path[k+1];
  if(a.x!==c.x&&a.y!==c.y){
    // Extend the previous run through the removed corner. Prefer moving
    // the free end when deleting the final bend.
    const axis=a.y===b.y?'y':'x';
    if(k===path.length-2)path[k+1]={...c,[axis]:a[axis]};
    else path[k-1]={...a,[axis]:c[axis]};
  }
  path.splice(k,1);
  return replace(d,t,path,k-1);
}
