import {world} from '../../../../api/src/drawings/rotation';
import {dimensions,type Drawing} from '../model';
import type {Circuit,Panel,Point} from '../model';
import {jumper,terminal} from './wiring';

function distinct(path:Point[]){
  return path.filter((p,i)=>!i||p.x!==path[i-1].x||p.y!==path[i-1].y);
}

export function planRoute(d:Drawing,s:Circuit,a:Panel,b:Panel,index:number,preview?:Point[]){
  const path=routeFor(s,a,b,index,preview);
  const first=d.structures?.find(f=>f.id===a.structureId)??{...a,...dimensions(a)},last=d.structures?.find(f=>f.id===b.structureId)??{...b,...dimensions(b)};
  if(!first?.rotationDeg&&!last?.rotationDeg)return path;
  const manual=preview||s.jumpers?.some(j=>j.from===a.id&&j.to===b.id);
  if(first===last&&!manual)return path.map(p=>world(p,first));
  const start=world(path[0],first),end=world(path[path.length-1],last);
  return manual?[start,...path.slice(1,-1),end]:[start,{x:start.x,y:end.y},end];
}

export function routeFor(s:Circuit,a:Panel,b:Panel,index:number,preview?:Point[]){
  const bends=preview??s.jumpers?.find(j=>j.from===a.id&&j.to===b.id)?.points;
  return distinct(bends?[terminal(a,'positive'),...bends,terminal(b,'negative')]:jumper(a,b,index));
}

const horizontal=(a:Point,b:Point)=>Math.abs(b.x-a.x)>=Math.abs(b.y-a.y);

// Split without changing the route or the electrical connection. The selected
// portion can then be pulled aside while its neighbours stay anchored.
export function splitSection(path:Point[],index:number,fractions:number[],visible=path){
  const a=visible[index],b=visible[index+1];
  const breaks=fractions.map(t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}));
  return [...path.slice(1,index+1),...breaks,...path.slice(index+1,-1)];
}

// Work from the pointer-down path on every frame. The first and last points are fixed contacts.
export function slideSection(path:Point[],index:number,delta:Point,snapped?:number){
  const a=path[index],b=path[index+1];
  const axis=horizontal(a,b)?'y':'x';
  const level=snapped??((a[axis]+b[axis])/2+delta[axis]);
  // Collinear neighbours are user breaks. Keep their ends in place and add
  // perpendicular legs instead of stretching the neighbouring run diagonally.
  const keepA=index===0||path[index-1][axis]===a[axis];
  const keepB=index+2===path.length||path[index+2][axis]===b[axis];
  const before=path.slice(0,index+Number(keepA)),after=path.slice(index+2-Number(keepB));
  return distinct([...before,{...a,[axis]:level},{...b,[axis]:level},...after]).slice(1,-1);
}

// A corner moves its two neighbouring legs. At a terminal only slide along the attached leg.
export function slideCorner(path:Point[],index:number,target:Point){
  const out=path.slice();
  const vertex={...target};
  for(const j of [index-1,index+1]){
    const axis=horizontal(path[j],path[index])?'y':'x';
    if(j===0||j===path.length-1)vertex[axis]=path[j][axis];
    else out[j]={...path[j],[axis]:vertex[axis]};
  }
  out[index]=vertex;
  return out.slice(1,-1);
}

// The longest run can be nudged from the inspector even when completely hidden by another lead.
export function longestSection(path:Point[],count=path.length-1){
  let index=0,max=0;
  for(let i=0;i<count;i++){
    const length=Math.hypot(path[i].x-path[i+1].x,path[i].y-path[i+1].y);
    if(length>max){index=i;max=length;}
  }
  return index;
}

export function mainRun(path:Point[],axis:'x'|'y'){
  let best=-1,length=0;
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],span=Math.abs(a[axis]-b[axis]);
    if(span>length&&horizontal(a,b)===(axis==='x')){best=i;length=span;}
  }
  return best;
}

export function squarePath(path:Point[]){
  const out:Point[]=[];
  for(const [i,p] of path.entries()){
    const a=path[i-1];
    if(a&&a.x!==p.x&&a.y!==p.y){
      const prev=out.at(-2);
      const across=prev?prev.x===a.x:horizontal(a,p);
      out.push(across?{x:p.x,y:a.y}:{x:a.x,y:p.y});
    }
    out.push(p);
    while(out.length>=3){
      const [a,b,c]=out.slice(-3);
      if(!(a.x===b.x&&b.x===c.x||a.y===b.y&&b.y===c.y))break;
      out.splice(-2,1);
    }
  }
  return distinct(out).slice(1,-1);
}
