import type {Vertex} from '../geometry';

export type Surface={points:Vertex[];margin:number;id:string};
type Span=[number,number];
function union(v:Span[]){
  const result:Span[]=[];
  for(const [a,b] of v.sort((a,b)=>a[0]-b[0])){
    const last=result.at(-1);
    if(last&&last[1]>=a)last[1]=Math.max(b,last[1]);
    else result.push([a,b]);
  }
  return result;
}
function subtract(spans:Span[],cuts:Span[]){
  const result:Span[]=[];
  for(let [a,b] of spans){
    for(const [c,d] of cuts){
      if(d<=a)continue;
      if(c>=b)break;
      if(c>a)result.push([a,c]);
      a=Math.max(a,d);
    }
    if(a<b)result.push([a,b]);
  }
  return result;
}
// Horizontal slice of the polygon and edge capsules at the requested clearance.
function slice({points,margin:r}:Surface,y:number,inside:boolean){
  const xs:number[]=[],bands:Span[]=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],dx=b.x-a.x,dy=b.y-a.y;
    if((a.y>y)!==(b.y>y))xs.push(a.x+dx*(y-a.y)/dy);
    if(!r||y<Math.min(a.y,b.y)-r||y>Math.max(a.y,b.y)+r)continue;
    const hits:number[]=[];
    for(const p of [a,b]){
      const sq=r*r-(y-p.y)**2;
      if(sq>=0)hits.push(p.x-Math.sqrt(sq),p.x+Math.sqrt(sq));
    }
    if(dy){
      const len=Math.hypot(dx,dy);
      for(const sign of [-1,1]){
        const t=(y-a.y-sign*r*dx/len)/dy;
        if(t>=0&&t<=1)hits.push(a.x+t*dx-sign*r*dy/len);
      }
    }
    if(hits.length)bands.push([Math.min(...hits),Math.max(...hits)]);
  }
  xs.sort((a,b)=>a-b);
  const spans:Span[]=[];
  for(let i=1;i<xs.length;i+=2)spans.push([xs[i-1],xs[i]]);
  return inside?subtract(spans,union(bands)):union([...spans,...bands]);
}
export function usable(roof:Surface,areas:Surface[],cuts:Surface[],extra:Surface[]=[]){
  const roofs=[roof,...extra];
  const shapes=[...roofs,...areas,...cuts];
  const approximate=shapes.some(s=>s.points.some((p,i)=>{
    const q=s.points[(i+1)%s.points.length];
    return (q.x!==p.x&&q.y!==p.y)||(s.margin>0&&(s.points.length!==4||cuts.includes(s)));
  }));
  const ys=roofs.flatMap(r=>r.points.map(p=>p.y)),top=Math.min(...ys),bottom=Math.max(...ys);
  const stops=approximate?Array.from({length:257},(_,i)=>top+i*(bottom-top)/256):
    [...new Set(shapes.flatMap(s=>s.points.flatMap(p=>[p.y,p.y-s.margin,p.y+s.margin])))].sort((a,b)=>a-b);
  let total=0;
  for(let i=1;i<stops.length;i++){
    const y=(stops[i-1]+stops[i])/2;
    const base=union(roofs.flatMap(r=>slice(r,y,true)));
    if(!base.length)continue;
    const allowed=union(areas.flatMap(a=>slice(a,y,true)));
    const free=subtract(allowed,union(cuts.flatMap(c=>slice(c,y,false))));
    for(const [a,b] of free)for(const [c,d] of base)total+=Math.max(0,Math.min(b,d)-Math.max(a,c))*(stops[i]-stops[i-1]);
  }
  return {usable:Math.round(total/100)/100,approximate};
}
