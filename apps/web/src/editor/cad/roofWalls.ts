import {contains,mainOutline,simplePolygon,type Region,type Roof} from '../../../../api/src/drawings/geometry';
import {uid,type Drawing,type Point} from '../model';
import type {WallSettings} from './features';

const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.y-a.y);
const close=(a:Point,b:Point)=>distance(a,b)<.0005;
const dot=(a:Point,b:Point)=>a.x*b.x+a.y*b.y;
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x;
const delta=(a:Point,b:Point)=>({x:b.x-a.x,y:b.y-a.y});
const shift=(p:Point,u:Point,t:number)=>({x:p.x+u.x*t,y:p.y+u.y*t});
export const metres=(cm:number)=>+(cm/100).toFixed(4)+' m';

export function wallLevels(roof:Roof){
  const points=mainOutline(roof),[a,b,c,d]=points;
  const rectangle=points.length===4&&a.y===b.y&&b.x===c.x&&c.y===d.y&&d.x===a.x&&b.x>a.x&&c.y>a.y;
  const main={id:'deck',label:'Main roof',points,rectangle,z:0,tilt:0};
  const faces=roof.regions?.filter(r=>r.kind==='Roof face')??[];
  const highest=Math.max(0,...faces.filter(r=>!r.detached).map(r=>r.height));
  return [main,...faces.map(r=>({
    id:r.id,points:r.points,rectangle:false,tilt:r.tilt,
    label:(r.detached?'Building':r.height===highest?'Top roof':'Roof level')+' · '+r.name,
    z:r.height/100-(r.detached?roof.buildingHeightM??.45:0)
  }))];
}
export type WallLevel=ReturnType<typeof wallLevels>[number];

export function roofEdges(level:WallLevel){
  const {points,rectangle}=level;
  const sign=points.reduce((sum,a,i)=>sum+cross(a,points[(i+1)%points.length]),0)>0?1:-1;
  return points.map((a,i)=>{
    const b=points[(i+1)%points.length],length=distance(a,b);
    const u={x:(b.x-a.x)/length,y:(b.y-a.y)/length};
    const normal={x:-u.y*sign,y:u.x*sign};
    const label=rectangle?['Top','Right','Bottom','Left'][i]:'Edge '+(i+1);
    return {i,a,b,u,normal,length,label};
  });
}
type Edge=ReturnType<typeof roofEdges>[number];

// Match the actual full-length face even after a rename or a building turn.
export function edgeWall(roof:Roof,edge:Edge){
  return roof.regions?.find(r=>r.kind==='Parapet'&&r.points.length===4&&r.points.some((p,i)=>{
    const q=r.points[(i+1)%4];
    return close(p,edge.a)&&close(q,edge.b)||close(p,edge.b)&&close(q,edge.a);
  }));
}

// Use the longest wall face, so short end caps cannot win at a corner.
export function nearestRoofEdge(levels:WallLevel[],wall:Region){
  const [a,b]=wall.points.map((p,i)=>[p,wall.points[(i+1)%wall.points.length]])
    .sort(([a,b],[c,d])=>distance(c,d)-distance(a,b))[0];
  const mid=shift(a,delta(a,b),.5),axis=delta(a,b);
  const thickness=Math.max(...wall.points.map(p=>Math.abs(cross(axis,delta(a,p)))/distance(a,b)));
  const choices=levels.flatMap(level=>roofEdges(level).map(edge=>{
    const offset=delta(edge.a,mid);
    const near=shift(edge.a,edge.u,Math.max(0,Math.min(edge.length,dot(offset,edge.u))));
    const score=fittedDepth(wall,edge)?-1:distance(near,mid)+Math.abs(cross(axis,edge.u))/2;
    return {level,edge,score,thickness:+thickness.toFixed(4)};
  }));
  return choices.sort((a,b)=>a.score-b.score)[0];
}

function depth(wall:Region,edge:Edge){
  return dot(edge.normal,delta(edge.a,wall.points[2]));
}

function fittedDepth(wall:Region,edge:Edge){
  const [a,b,,p]=wall.points,t=depth(wall,edge);
  if(close(a,edge.a)&&close(b,edge.b)&&Math.abs(dot(edge.normal,delta(a,p))-t)<.0005)return t;
}

export function fittedEdge(roof:Roof,wall:Region){
  if(wall.kind!=='Parapet'||wall.points.length!==4)return;
  for(const level of wallLevels(roof)){
    for(const edge of roofEdges(level)){
      const thickness=fittedDepth(wall,edge);
      if(thickness)return {level,edge,thickness};
    }
  }
}

// Meet neighbouring inside faces at their true intersection, including returns
// at concave corners. Free ends are square unless the next edge cuts them short.
function innerEnd(p:Point,side:Edge,t:number,adjacent:Edge,other:number|undefined){
  const q=shift(p,side.normal,t);
  const det=cross(side.normal,adjacent.normal);
  if(Math.abs(det)<1e-8)return q;
  if(other===undefined&&dot(adjacent.normal,delta(p,q))*Math.sign(t)>=-1e-8)return q;
  const k=other??0;
  return {x:p.x+(t*adjacent.normal.y-k*side.normal.y)/det,
    y:p.y+(k*side.normal.x-t*adjacent.normal.x)/det};
}

function validateWalls(walls:Region[]){
  for(const {points:p} of walls){
    if(p.some(q=>!(Math.max(Math.abs(q.x),Math.abs(q.y))<=10000)))throw Error('Keep walls within 100 m of the drawing origin.');
    if(!simplePolygon(p)||dot(delta(p[0],p[1]),delta(p[3],p[2]))<=0)
      throw Error('The wall is too thick for these roof corners.');
  }
}

// Only full edge walls follow a dimension edit. Ground walls, short spans and
// freehand polygons remain independent. A rigid turn already moves them all.
export function followRoofWalls(before:Roof,after:Roof,id='deck'):Roof{
  if(!after.regions?.some(r=>r.kind==='Parapet'))return after;
  const old=wallLevels(before).find(l=>l.id===id),level=wallLevels(after).find(l=>l.id===id);
  if(!old||!level||old.points.length!==level.points.length||old.points.every((p,i)=>close(p,level.points[i])))return after;
  const sides=roofEdges(level),n=sides.length;
  const fitted=roofEdges(old).map(edge=>{
    const wall=edgeWall(before,edge);
    if(!wall||!after.regions?.includes(wall))return;
    const t=fittedDepth(wall,edge);
    if(t)return {wall,t};
  });
  const updates=new Map<string,Region>();
  fitted.forEach((match,i)=>{
    if(!match)return;
    const {wall,t}=match,side=sides[i];
    const end=(p:Point,j:number)=>{
      const other=fitted[j]?.t;
      return innerEnd(p,side,t,sides[j],other&&other*t>0?other:undefined);
    };
    const points=[side.a,side.b,end(side.b,(i+1)%n),end(side.a,(i+n-1)%n)];
    if(points.some((p,index)=>!close(p,wall.points[index])))updates.set(wall.id,{...wall,points});
  });
  if(!updates.size)return after;
  validateWalls([...updates.values()]);
  return {...after,regions:after.regions.map(r=>updates.get(r.id)??r)};
}

// Split the face a short distance inside its outer edge. Coincident segments
// and corners shared with an upper floor must not lift an entire lower wall.
function spans(roof:Roof,level:WallLevel,side:Edge,settings:WallSettings){
  const {startGap=0,endGap=0,opening}=settings;
  const end=side.length-endGap;
  if(!(startGap>=0&&endGap>=0&&end-startGap>=1))throw Error('Leave at least 1 cm of wall between the end gaps.');
  const breaks=[startGap,end],a=shift(side.a,side.normal,.001);
  const higher=(roof.regions??[]).filter(r=>r.kind==='Roof face'&&!r.detached&&r.id!==level.id&&r.height>level.z*100+.0001);
  for(const r of higher)r.points.forEach((p,i)=>{
    const u=delta(p,r.points[(i+1)%r.points.length]),det=cross(side.u,u);
    if(Math.abs(det)<1e-9)return;
    const t=cross(delta(a,p),u)/det,k=cross(delta(a,p),side.u)/det;
    if(k>=0&&k<=1&&t>startGap&&t<end)breaks.push(t);
  });
  if(opening){
    if(!(opening.start>=startGap&&opening.width>=1&&opening.start+opening.width<=end&&opening.height>=1&&opening.height<=settings.height))
      throw Error('Fit the opening within the remaining wall length and height.');
    breaks.push(opening.start,opening.start+opening.width);
  }
  breaks.sort((x,y)=>x-y);
  return breaks.slice(1).flatMap((right,i)=>{
    const left=breaks[i],mid=(left+right)/2;
    if(right-left<.0001||higher.some(r=>contains(shift(a,side.u,mid),r.points)))return [];
    const offset=opening&&mid>opening.start&&mid<opening.start+opening.width?opening.height:0;
    return offset===settings.height?[]:[{left,right,offset}];
  });
}

export function perimeter(d:Drawing,settings:WallSettings,edges:number[],levelId='deck',fit?:Region){
  const level=wallLevels(d.roof).find(l=>l.id===levelId);
  if(!level||!edges.length||fit&&edges.length!==1)throw Error('Choose a roof edge for the wall.');
  if(edges.length!==1&&(settings.startGap||settings.endGap||settings.opening))throw Error('Pick one edge for a partial wall.');
  const {height,thickness,outside}=settings;
  if(!(height>=1&&height<=10000&&thickness>=1&&thickness<=1000))throw Error('Check wall height and thickness.');
  const sides=roofEdges(level),n=sides.length,chosen=new Set(edges);
  const existing=sides.map(s=>edgeWall(d.roof,s));
  const t=outside?-thickness:thickness;
  const runs=sides.map(s=>chosen.has(s.i)?spans(d.roof,level,s,settings):[]);
  const joins=new Map<string,Region>();
  function end(i:number,atStart:boolean){
    const side=sides[i],j=(i+(atStart?n-1:1))%n,adj=sides[j],p=atStart?side.a:side.b;
    const neighbour=existing[j];
    if(chosen.has(j)&&runs[j].some(r=>atStart?r.right>=adj.length-.0001:r.left<.0001))return innerEnd(p,side,t,adj,t);
    const other=neighbour&&fittedDepth(neighbour,adj);
    if(!neighbour||neighbour.id===fit?.id||!other||other*t<=0)
      return innerEnd(p,side,t,adj,undefined);
    const corner=innerEnd(p,side,t,adj,other);
    const k=atStart?2:3;
    // A second operation can complete a corner. Only move its shared inside tip.
    if(!close(corner,neighbour.points[k])){
      const points=[...(joins.get(neighbour.id)??neighbour).points];
      points[k]=corner;
      joins.set(neighbour.id,{...neighbour,points});
    }
    return corner;
  }
  const walls=[...chosen].flatMap(i=>{
    const side=sides[i];
    if(!side)throw Error('Choose an edge on this roof.');
    if(fit&&existing[i]&&existing[i]?.id!==fit.id)throw Error('There is already a wall on this edge.');
    const prior=fit??existing[i];
    const previous=(d.roof.regions??[]).filter(r=>{
      if(r.kind!=='Parapet'||r.wallSupport!==levelId||r.points.length!==4||r.id===prior?.id)return false;
      return r.points.slice(0,2).every(p=>{
        const v=delta(side.a,p),x=dot(v,side.u);
        return Math.abs(dot(v,side.normal))<.0005&&x>=-.0005&&x<=side.length+.0005;
      });
    });
    return runs[i].map(({left,right,offset},k)=>{
      const a=shift(side.a,side.u,left),b=shift(side.a,side.u,right);
      const points=[a,b,right>=side.length-.0001?end(i,false):shift(b,side.normal,t),left<.0001?end(i,true):shift(a,side.normal,t)];
      const match=previous.find(r=>close(r.points[0],a)&&close(r.points[1],b));
      const original=k===0&&prior?prior:match;
      if(previous.some(r=>{
        if(r===original)return false;
        const x=r.points.slice(0,2).map(p=>dot(delta(side.a,p),side.u));
        return Math.max(...x)>left+.0005&&Math.min(...x)<right-.0005;
      }))throw Error('A partial wall occupies this span. Select it to refit or choose a clear span.');
      const name=(levelId==='deck'?'Wall':level.label.slice(0,42))+' · '+side.label;
      const wall:Region=original??{id:uid(),kind:'Parapet',name,margin:0,tilt:0,azimuth:180,height,points};
      if(original&&(!close(original.points[0],a)||!close(original.points[1],b)||depth(original,side)*t<0||offset!==(original.baseOffset??0))&&
        (d.inverters.some(inv=>inv.wallMount?.wallId===wall.id)||d.engineering?.boards?.some(b=>b.mount?.wallId===wall.id)||d.wallPassages?.some(p=>p.wallId===wall.id)))
        throw Error('Detach equipment and openings before changing this wall’s mounting face.');
      return {...wall,height:height-offset,wallSupport:levelId,baseOffset:offset||undefined,points};
    });
  });
  if(!walls.length)throw Error('This edge is covered. Pick the upper roof or another edge.');
  const updates=[...walls,...joins.values()];
  validateWalls(updates);
  if(chosen.size===n&&runs.every(r=>r.length===1)&&!simplePolygon(sides.map((_,i)=>end(i,true))))
    throw Error('The wall is too thick for these roof corners.');
  return updates;
}
