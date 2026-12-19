import type {Point} from '../model';

type Axis='x'|'y';
export type Target={axis:Axis;level:number;a:Point;b:Point};
export type Alignment=Target&{anchor:number;side:number;spacing:number};
export function axes(paths:Point[][]){
  const targets:Target[]=[];
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(a.x===b.x&&a.y!==b.y)targets.push({axis:'x',level:a.x,a,b});
    if(a.y===b.y&&a.x!==b.x)targets.push({axis:'y',level:a.y,a,b});
  }
  // Sort once per gesture so a stack of parallel cables is cheap to scan on every frame.
  return targets.sort((a,b)=>a.level-b.level);
}

const epsilon=1e-7;
const rounded=(n:number)=>+n.toFixed(7);
export function beside(g:Alignment,spacing:number){
  return rounded(g.anchor+g.side*spacing);
}

function intersects(a:Point,b:Point,t:Target){
  const along=t.axis==='y'?'x':'y';
  return Math.max(a[along],b[along])>=Math.min(t.a[along],t.b[along])&&
         Math.min(a[along],b[along])<=Math.max(t.a[along],t.b[along]);
}

export function freeLane(a:Point,b:Point,axis:Axis,level:number,targets:Target[],spacing:number){
  return !targets.some(t=>t.axis===axis&&Math.abs(level-t.level)<spacing-epsilon&&intersects(a,b,t));
}

// Each parallel run blocks an interval on either side. Merge overlapping intervals before
// snapping, so the next cable lands beside the bundle even if a nearer lane is occupied.
export function alignCable(path:Point[],index:number,by:Point,targets:Target[],tolerance:number,spacing:number,grid=by):Alignment|undefined{
  const a=path[index],b=path[index+1];
  const axis=Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
  const along=axis==='y'?'x':'y';
  const level=(a[axis]+b[axis])/2,desired=level+by[axis];
  let guide:Alignment|undefined,best=Infinity;
  let first:Target|undefined,last:Target|undefined;
  function offer(low:Target,high:Target){
    const start=low.level-spacing,end=high.level+spacing;
    const midpoint=(start+end)/2;
    // When dropped exactly on a cable, stay on the side from which it was approached.
    const left=Math.abs(desired-midpoint)<epsilon?level<=midpoint:desired<midpoint;
    const side=left?-1:1;
    const ref=side<0?low:high;
    const dest=rounded(ref.level+side*spacing);
    const score=Math.abs(desired-dest);
    const onGrid=level+grid[axis];
    const blocked=desired>=start&&desired<=end||onGrid>start&&onGrid<end;
    if((!blocked&&score>tolerance)||score>=best)return;
    best=score;
    const lo=Math.min(a[along],b[along],ref.a[along],ref.b[along])-tolerance*2;
    const hi=Math.max(a[along],b[along],ref.a[along],ref.b[along])+tolerance*2;
    guide={axis,level:dest,anchor:ref.level,side,spacing,
      a:{...a,[axis]:dest,[along]:lo},b:{...b,[axis]:dest,[along]:hi}};
  }
  if(tolerance>=0)for(const t of targets){
    if(t.axis!==axis||!intersects(a,b,t))continue;
    if(first&&last&&t.level-last.level>=2*spacing-epsilon){
      offer(first,last);
      first=undefined;
    }
    first??=t;
    last=t;
  }
  if(first&&last)offer(first,last);
  return guide;
}

// A deterministic alternative to dragging. Consider only overlapping spans,
// skip occupied lanes, and choose the nearest available side of the bundle.
export function parallelLanes(a:Point,b:Point,targets:Target[],spacing:number){
  const axis=Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
  const level=(a[axis]+b[axis])/2;
  const nearby=targets.filter(t=>t.axis===axis&&intersects(a,b,t));
  // Sorted target levels form blocked intervals of +/- spacing.
  // Check just their exposed boundaries, including exact gaps between intervals.
  let best:number|undefined;
  function consider(value:number){
    const v=rounded(value);
    if(Math.abs(v)<=10000&&(best===undefined||Math.abs(v-level)<Math.abs(best-level)))best=v;
  }
  for(let i=0;i<nearby.length;i++){
    const v=nearby[i].level;
    if(!i||v-nearby[i-1].level>=2*spacing-epsilon)consider(v-spacing);
    if(i===nearby.length-1||nearby[i+1].level-v>=2*spacing-epsilon)consider(v+spacing);
  }
  return {overlap:nearby.some(t=>Math.abs(level-t.level)<spacing-epsilon),best};
}

export type NamedRoute={key:string;name:string;path:Point[]};

// Offer only parallel sections that share some length. A run that just touches
// the end of the selection can obstruct a lane but is a poor alignment reference.
export function laneChoices(a:Point,b:Point,routes:NamedRoute[],spacing:number){
  const axis=Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'y':'x';
  const along=axis==='y'?'x':'y';
  const level=(a[axis]+b[axis])/2;
  const refs=routes.flatMap(r=>r.path.slice(1).flatMap((q,i)=>{
    const p=r.path[i];
    const span=Math.min(Math.max(a[along],b[along]),Math.max(p[along],q[along]))-
      Math.max(Math.min(a[along],b[along]),Math.min(p[along],q[along]));
    if(p[axis]!==q[axis]||span<=epsilon)return [];
    return [{key:r.key+'/'+i,name:r.name+' · §'+(i+1),level:p[axis],span}];
  })).sort((r,s)=>Math.abs(r.level-level)-Math.abs(s.level-level)||s.span-r.span);
  const targets=axes(routes.map(r=>r.path)).filter(t=>t.axis===axis&&intersects(a,b,t));
  function besideLevel(reference:number,side:-1|1){
    let candidate=rounded(reference+side*spacing);
    for(let i=0;i<targets.length;i++){
      const t=targets[side>0?i:targets.length-1-i];
      if(Math.abs(t.level-candidate)<spacing-epsilon)candidate=rounded(t.level+side*spacing);
    }
    return Math.abs(candidate)<=10000?candidate:undefined;
  }
  return {refs,besideLevel,targets};
}
