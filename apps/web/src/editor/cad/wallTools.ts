import clipping,{type Polygon} from 'polygon-clipping';
import {siteSolids,wallEdges} from '../../../../api/src/drawings/solar';
import type {Region} from '../../../../api/src/drawings/geometry';
import type {Drawing} from '../model';
import {turn} from '../../../../api/src/drawings/rotation';
import {villaEdges,villaGaps} from './villaWalls';
import {footprintsOverlap,mainOutline,separateBuildings} from '../../../../api/src/drawings/geometry';
import {rectangleInfo,featureBox,resizeFeature,setFeatures} from './features';

export function wallGaps(d:Drawing,r:Region){
  const solids=siteSolids(d.roof);
  return solids.flatMap(s=>{
    if(s.id===r.id||!['Deck','Roof face','Parapet'].includes(s.kind))return [];
    return wallEdges(s).flatMap(e=>{
      const dx=e.normal.x,dy=-e.normal.y;
      const coords=r.points.map(p=>{
        const x=p.x-e.a.x*100,y=p.y+e.a.y*100;
        return {n:x*dx+y*dy,u:(x*(e.b.x-e.a.x)-y*(e.b.y-e.a.y))/e.length};
      });
      const gap=Math.min(...coords.map(p=>p.n));
      if(gap<-.001||Math.max(...coords.map(p=>p.u))<0||Math.min(...coords.map(p=>p.u))>e.length*100)return [];
      return [{id:s.id+'/'+e.edge,name:s.name+' · '+e.direction+' '+(e.edge+1),gap:Math.max(0,gap),dx,dy,building:s.kind!=='Parapet'}];
    });
  }).sort((a,b)=>Number(b.building)-Number(a.building)||a.gap-b.gap);
}

// Pull the end of a straight run to the nearest face without changing thickness.
export function snapWall(r:Region,walls:Region[],reach:number){
  if(r.points.length!==4)return r;
  const box=featureBox(r);
  if(r.points.some(p=>![box.x,box.x+box.w].some(x=>Math.abs(x-p.x)<1e-6)||![box.y,box.y+box.h].some(y=>Math.abs(y-p.y)<1e-6)))return r;
  const horizontal=box.w>=box.h;
  const axis=horizontal?'x':'y',span=horizontal?'w':'h',cross=horizontal?'y':'x',width=horizontal?'h':'w';
  const lo=box[axis],hi=lo+box[span];
  const matches=walls.flatMap(w=>{
    if(w.id===r.id||w.kind!=='Parapet')return [];
    const b=featureBox(w);
    if(b[cross]>=box[cross]+box[width]||b[cross]+b[width]<=box[cross])return [];
    return [b[axis],b[axis]+b[span]];
  });
  const closest=(x:number)=>matches.reduce((a,b)=>Math.abs(b-x)<=reach&&Math.abs(b-x)<Math.abs(a-x)?b:a,Infinity);
  const a=closest(lo),b=closest(hi);
  const start=isFinite(a)?a:lo,end=isFinite(b)?b:hi;
  if(end-start<1||start===lo&&end===hi)return r;
  return resizeFeature(r,{...box,[axis]:start,[span]:end-start});
}

// Square a pair of nearby perpendicular ends in their shared local axes.
function corner(a:Region,b:Region,extend=false){
  const first=rectangleInfo(a),second=rectangleInfo(b);
  const angle=first.angle+(first.h>first.w?90:0);
  const other=second.angle+(second.h>second.w?90:0);
  if(!first.exact||!second.exact||Math.abs(Math.cos((angle-other)*Math.PI/180))>1e-6)return;
  const local=(r:Region)=>({...r,points:r.points.map(p=>turn(p,first.origin,-angle))});
  const x=local(a),y=local(b),u=featureBox(x),v=featureBox(y);
  const right=v.x+v.w/2>u.x+u.w/2,down=u.y+u.h/2>v.y+v.h/2;
  const endX=right?u.x+u.w:u.x,endY=down?v.y+v.h:v.y;
  if(!extend&&(Math.abs(endX-v.x-v.w/2)>30+v.w/2||Math.abs(endY-u.y-u.h/2)>30+u.h/2))return;
  const left=right?u.x:v.x,top=down?v.y:u.y;
  const w=(right?v.x+v.w:u.x+u.w)-left,h=(down?u.y+u.h:v.y+v.h)-top;
  if(w<=v.w||h<=u.h)return;
  const outerX=right?v.x+v.w:v.x,innerX=right?v.x:v.x+v.w,farX=right?u.x:u.x+u.w;
  const outerY=down?u.y+u.h:u.y,innerY=down?u.y:u.y+u.h,farY=down?v.y:v.y+v.h;
  const outline:Polygon=[[[farX,outerY],[outerX,outerY],[outerX,farY],[innerX,farY],[innerX,innerY],[farX,innerY]]];
  return {angle,origin:first.origin,outline};
}

export function joinWalls(d:Drawing,a:Region,b:Region,extend=false){
  const ids=[a.id,b.id];
  if(d.inverters.some(v=>v.wallMount&&ids.includes(v.wallMount.wallId))||d.wallPassages?.some(v=>ids.includes(v.wallId)))
    throw Error('Detach the inverter or wall opening before joining these walls.');
  const ring=(r:Region):Polygon=>[r.points.map(p=>[p.x,p.y])];
  let joint=corner(a,b);
  // An explicit Join can bridge the two offsets left by separately placed
  // walls on adjacent villa sides. Drawing with snap keeps its short reach.
  let extended=false;
  if(extend&&!joint&&a.points.length===4&&b.points.length===4){
    const x=villaGaps(d,a)[0],y=villaGaps(d,b)[0],n=villaEdges(d).length;
    if(x&&y&&[1,n-1].includes(Math.abs(x.face-y.face))){
      joint=corner(a,b,true);
      extended=!!joint;
    }
  }
  let merged=joint?clipping.union(joint.outline):clipping.union(ring(a),ring(b));
  if(merged.length>1)merged=clipping.union(ring(snapWall(a,[b],30)),ring(b));
  if(merged.length!==1||merged[0].length!==1)throw Error('Bring wall ends together. The result must be one connected outline without holes.');
  const wall={...a,points:merged[0][0].slice(0,-1).map(([x,y])=>joint?turn({x,y},joint.origin,joint.angle):{x,y})};
  if(extended&&(villaGaps(d,wall).length!==2||[mainOutline(d.roof),...separateBuildings(d.roof).map(f=>f.points)].some(p=>footprintsOverlap(p,wall.points))))
    throw Error('There is no clear corner between these two sides.');
  const next=setFeatures({...d,roof:{...d.roof,regions:d.roof.regions?.filter(r=>r.id!==b.id)}},[wall]);
  // Union can renumber or reverse edges. Preserve the anchor in world space.
  const old=siteSolids(d.roof),edges=wallEdges(siteSolids(next.roof).find(s=>s.id===a.id)!);
  const e=d.engineering;
  if(!e?.boards?.some(v=>v.mount&&ids.includes(v.mount.wallId)))return next;
  const boards=e.boards.map(v=>{
    const m=v.mount;
    if(!m||!ids.includes(m.wallId))return v;
    const before=wallEdges(old.find(s=>s.id===m.wallId)!)[m.edge];
    const t=m.along/100/before.length;
    for(const edge of edges){
      const x=before.a.x+(before.b.x-before.a.x)*t-edge.a.x,y=before.a.y+(before.b.y-before.a.y)*t-edge.a.y;
      if(Math.abs(x*edge.normal.x+y*edge.normal.y)>.0001||Math.hypot(edge.normal.x-before.normal.x,edge.normal.y-before.normal.y)>.0001)continue;
      const along=100*(x*(edge.b.x-edge.a.x)+y*(edge.b.y-edge.a.y))/edge.length;
      if(along>=m.width/2&&along<=edge.length*100-m.width/2+1e-6)
        return {...v,mount:{...m,wallId:a.id,edge:edge.edge,along}};
    }
    throw Error('Move '+v.name+' away from the join first.');
  });
  return {...next,engineering:{...e,boards,revision:e.revision+1}};
}
