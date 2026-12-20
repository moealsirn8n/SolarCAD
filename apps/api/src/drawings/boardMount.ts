import type {Engineering} from './engineering-schema';
import {siteSolids,wallEdges,type Solid} from './solar';
import type {Roof} from './geometry';

type Board=NonNullable<Engineering['boards']>[number];
export type BoardMount=NonNullable<Board['mount']>;
export const boardDefaults={height:100,width:60,depth:20,top:180,gap:60,flush:false};

export function boardAnchor(solids:Solid[],m:BoardMount){
  const wall=solids.find(s=>s.id===m.wallId);
  if(!wall||!['Deck','Parapet','Roof face'].includes(wall.kind))return;
  const edge=wallEdges(wall)[m.edge];
  if(!edge)return;
  const {a,b,length,normal}=edge;
  const t=m.along/(100*length);
  const offset=(m.flush?-1:1)*m.depth/200;
  const x=a.x+(b.x-a.x)*t+normal.x*offset,y=a.y+(b.y-a.y)*t+normal.y*offset;
  const top=solids[0].base+m.top/100;
  const bottom=top-m.height/100;
  const limit=a.z+(b.z-a.z)*t-Math.abs(b.z-a.z)*m.width/(200*length);
  const fits=m.along>=m.width/2&&m.along+m.width/2<=length*100+1e-6&&bottom>=wall.base-1e-6&&top<=limit+1e-6;
  return {x:x*100,y:-y*100,angle:Math.atan2(normal.x,-normal.y),normal,top,bottom,fits};
}

export function alignBoards(roof:Roof,e:Engineering){
  if(!e.boards?.some(b=>b.mount))return e;
  const solids=siteSolids(roof);
  const boards=e.boards.map(b=>{
    const m=b.mount;
    if(!m)return b;
    const at=boardAnchor(solids,m);
    if(!at?.fits)throw Error(b.name+' · Check wall height, DB top and distance from wall ends. Detach before removing a wall.');
    for(const other of e.boards??[]){
      const n=other.mount;
      if(other.id===b.id||!n||n.wallId!==m.wallId||n.edge!==m.edge)continue;
      if(Math.abs(n.along-m.along)<(m.width+n.width)/2-1e-6&&n.top>m.top-m.height&&m.top>n.top-n.height)
        throw Error(b.name+' overlaps '+other.name+'. Adjust the distance or use Place beside.');
    }
    const x=at.x-m.width/2,y=at.y-m.depth/2;
    if(Math.max(Math.abs(x),Math.abs(y))>10000)throw Error('Keep the board within 100 m of the origin.');
    return x===b.position.x&&y===b.position.y?b:{...b,position:{x,y}};
  });
  return boards.some((b,i)=>b!==e.boards![i])?{...e,boards}:e;
}
