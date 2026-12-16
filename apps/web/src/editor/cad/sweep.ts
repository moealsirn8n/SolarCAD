import {dimensions,type Panel,type Point} from '../model';

// Intersect the entire pointer segment with each rectangle. Even a fast drag
// with no intermediate browser events visits panels in traversal order.
export function crossed(panels:Panel[],a:Point,b:Point){
  const hits:{id:string;t:number}[]=[];
  for(const panel of panels){
    const {w,h}=dimensions(panel);
    let first=0,last=1;
    for(const axis of ['x','y'] as const){
      const start=panel[axis],end=start+(axis==='x'?w:h);
      const delta=b[axis]-a[axis];
      if(!delta){
        if(a[axis]<start||a[axis]>=end)last=-1;
        continue;
      }
      const t1=(start-a[axis])/delta,t2=(end-a[axis])/delta;
      first=Math.max(first,Math.min(t1,t2));
      last=Math.min(last,Math.max(t1,t2));
    }
    if(first<=last)hits.push({id:panel.id,t:first});
  }
  return hits.sort((a,b)=>a.t-b.t).map(hit=>hit.id);
}
