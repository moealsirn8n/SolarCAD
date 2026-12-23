import type {Drawing,Point} from '../model';
import {contained} from '../cad/levels';

export function routeZones(d:Drawing,buffer:number){
  const regions=(d.roof.regions??[]).filter(r=>r.kind==='Obstacle'||r.kind==='Walkway');
  return [...regions,...(d.roof.exclusions??[]).map((points,i)=>({name:'Exclusion '+(i+1),points,margin:d.roof.clearance??0}))].map(r=>{
    const gap=r.margin+buffer,xs=r.points.map(p=>p.x),ys=r.points.map(p=>p.y);
    return {name:r.name,left:Math.min(...xs)-gap,right:Math.max(...xs)+gap,top:Math.min(...ys)-gap,bottom:Math.max(...ys)+gap};
  });
}
type Zone=ReturnType<typeof routeZones>[number];
// Clip a plan segment against the open interior. Edges at the requested gap are allowed.
export function enters(a:Point,b:Point,r:Zone){
  let low=0,high=1;
  function clip(start:number,delta:number,min:number,max:number){
    if(!delta)return start>min&&start<max;
    const p=(min-start)/delta,q=(max-start)/delta;
    low=Math.max(low,Math.min(p,q));high=Math.min(high,Math.max(p,q));
    return low<high;
  }
  return clip(a.x,b.x-a.x,r.left,r.right)&&clip(a.y,b.y-a.y,r.top,r.bottom);
}

// A* on horizontal and vertical tracks at zone edges and roof corners.
// Share a budget across leads so a complex design can still be reviewed interactively.
export function detour(from:Point,to:Point,zones:Zone[],outline:Point[],budget={left:3000000}){
  if(zones.some(z=>enters(from,from,z)||enters(to,to,z)))return;
  const inside=outline.length>2&&contained([from],outline)&&contained([to],outline);
  const axis=(key:'x'|'y')=>[...new Set([from[key],to[key],...zones.flatMap(z=>key==='x'?[z.left,z.right]:[z.top,z.bottom]),
    ...inside?outline.map(p=>p[key]):[]])].sort((a,b)=>a-b);
  const xs=axis('x'),ys=axis('y'),width=xs.length,count=width*ys.length;
  if(count>10000||budget.left<=0)return;
  const index=(p:Point)=>xs.indexOf(p.x)+ys.indexOf(p.y)*width;
  const point=(i:number)=>({x:xs[i%width],y:ys[Math.floor(i/width)]});
  const start=index(from),end=index(to);
  const best=new Float64Array(count).fill(Infinity),parent=new Int32Array(count).fill(-1);
  const pending=[{i:start,cost:0,total:0}];
  best[start]=0;
  while(pending.length){
    const {i,cost}=pending.pop()!;
    if(cost>best[i])continue;
    if(i===end){
      const bends:Point[]=[];
      for(let k=parent[i],last=i;k!==-1;last=k,k=parent[k]){
        if(k===start)break;
        const a=point(last),b=point(k),c=point(parent[k]);
        if(a.x!==c.x&&a.y!==c.y)bends.push(b);
      }
      // An empty bend list would restore the default automatic lead.
      return bends.length?bends.reverse():[{x:(from.x+to.x)/2,y:(from.y+to.y)/2}];
    }
    const a=point(i);
    for(const j of [i-1,i+1,i-width,i+width]){
      if(j<0||j>=count)continue;
      const b=point(j);
      if(a.x!==b.x&&a.y!==b.y)continue;
      const next=cost+Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
      if(next>=best[j])continue;
      budget.left-=1+zones.length+(inside?outline.length:0);
      if(budget.left<0)return;
      if(zones.some(z=>enters(a,b,z))||inside&&!contained([a,b],outline))continue;
      parent[j]=i;best[j]=next;
      const total=next+Math.abs(b.x-to.x)+Math.abs(b.y-to.y);
      let lo=0,hi=pending.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(pending[mid].total>total)lo=mid+1;
        else hi=mid;
      }
      pending.splice(lo,0,{i:j,cost:next,total});
    }
  }
}
