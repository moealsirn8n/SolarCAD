import {contains} from '../../../../api/src/drawings/geometry';
import {buildScene,type Solid,type V,wallEdges} from '../../../../api/src/drawings/solar';
import {installation,overlaps} from '../installation/geometry';
import {endGaps,oppositeFace} from '../installation/endGaps';
import {siteRuns,type Run} from '../studies/siteWiring';
import type {Drawing,LayoutCheck} from '../model';

// Obstacle extrusions are vertical, with a flat top. Split each cable segment at
// both height limits and every footprint edge, including concave returns.
export function throughObstacle(a:V,b:V,s:Solid){
  const z=s.top[0].z;
  if(Math.max(a.z,b.z)<=s.base||Math.min(a.z,b.z)>=z)return false;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const cuts=[0,1];
  const cut=(t:number)=>{if(t>0&&t<1)cuts.push(t);};
  if(dz){cut((s.base-a.z)/dz);cut((z-a.z)/dz);}
  s.top.forEach((c,i)=>{
    const e=s.top[(i+1)%s.top.length],u=e.x-c.x,v=e.y-c.y,k=dx*v-dy*u;
    if(Math.abs(k)<1e-10)return;
    const t=((c.x-a.x)*dy-(c.y-a.y)*dx)/k;
    if(t>=0&&t<=1)cut(((c.x-a.x)*v-(c.y-a.y)*u)/k);
  });
  cuts.sort((x,y)=>x-y);
  return cuts.slice(1).some((end,i)=>{
    if(end-cuts[i]<1e-8)return false;
    const t=(end+cuts[i])/2,h=a.z+t*dz;
    return h>s.base&&h<z&&contains({x:a.x+t*dx,y:a.y+t*dy},s.top);
  });
}

export function obstacleHits(solids:Solid[],runs:Run[]){
  const hits:{run:Run;obstacle:Solid}[]=[];
  for(const s of solids.filter(s=>s.kind==='Obstacle')){
    const xs=s.top.map(v=>v.x),ys=s.top.map(v=>v.y);
    const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
    const seen=new Set<string>();
    for(const run of runs){
      const key=run.id+(run.link?'/link':'/lead');
      if(seen.has(key))continue;
      if(run.points.some((p,i)=>{
        if(!i)return false;
        const a=run.points[i-1];
        return Math.max(a.x,p.x)>left&&Math.min(a.x,p.x)<right&&Math.max(a.y,p.y)>bottom&&Math.min(a.y,p.y)<top&&throughObstacle(a,p,s);
      })){
        seen.add(key);hits.push({run,obstacle:s});
      }
    }
  }
  return hits;
}

export function cableChecks(d:Drawing):LayoutCheck[]{
  if(!d.roof.regions?.some(r=>r.kind==='Obstacle'&&r.height>0)||(!d.strings.length&&!d.engineering?.boards?.length))return [];
  const scene=buildScene(d),names=new Map(d.strings.map(s=>[s.id,s.name]));
  return obstacleHits(scene.solids,siteRuns(d,scene)).map(({run,obstacle})=>{
    const name=names.get(run.id)??run.feedName??'Cable';
    const part=run.link?' · panel link':run.feed?'':' · DC lead';
    return {kind:'cable',cable:run.link?'link':run.feed?'feed':'lead',ids:[run.id],reference:obstacle.id,
      text:name+part+' crosses '+obstacle.name+' at its modeled height.'};
  });
}

export function mountChecks(d:Drawing){
  const checks:LayoutCheck[]=[];
  if(!d.inverters.some(i=>i.wallMount)&&!d.engineering?.boards?.some(b=>b.mount))return checks;
  const {items,walls}=installation(d);
  for(const inv of d.inverters)if(inv.wallMount&&!items.some(s=>s.id===inv.id))
    checks.push({kind:'mount',ids:[inv.id],text:(inv.name||'Inverter')+' needs a valid mounting face.'});
  items.forEach((a,i)=>{
    const wall=walls.find(w=>w.id===a.wallId),edges=wall&&wallEdges(wall),face=edges?.[a.edge];
    const add=(text:string)=>checks.push({kind:'mount',ids:[a.id],text:a.name+' · '+text});
    if(!face||!edges){add('Mounting wall is missing.');return;}
    const {left,right}=endGaps(face,a.width,a.along);
    const back=a.flush&&oppositeFace(edges,face,a.width,a.along);
    if(back&&a.depth>back.thickness+1e-5)add('Cabinet depth exceeds the '+back.thickness.toFixed(1)+' cm wall.');
    if(Math.min(left,right)<(a.role==='Inverter'?2:0)-1e-5)
      add('Check the end gaps. Left '+left.toFixed(1)+' cm · right '+right.toFixed(1)+' cm.');
    for(const b of items.slice(i+1))if(overlaps(a,b))
      checks.push({kind:'mount',ids:[a.id,b.id],text:a.name+' overlaps '+b.name+' on the same wall.'});
  });
  return checks;
}
