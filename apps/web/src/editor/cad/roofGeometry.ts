import {followRoofWalls} from './roofWalls';
import {simplePolygon,type Roof,type Vertex} from '../../../../api/src/drawings/geometry';

export type Axis='width'|'height';
export type Handle={index:number;edge:boolean};

export function roofBox(roof:Roof){
  const points=roof.boundary??[{x:0,y:0},{x:roof.width,y:0},{x:roof.width,y:roof.height},{x:0,y:roof.height}];
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
  const rectangle=points.length===4&&points[0].x===left&&points[0].y===top&&points[1].x===right&&points[1].y===top
    &&points[2].x===right&&points[2].y===bottom&&points[3].x===left&&points[3].y===bottom;
  return {points,left,top,right,bottom,width:right-left,height:bottom-top,rectangle};
}

function check(roof:Roof,points:Vertex[],rectangle:boolean){
  if(points.some(p=>![p.x,p.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=10000)))
    throw Error('Keep the roof within 100 m of the drawing origin.');
  if(rectangle){
    const width=points[2].x-points[0].x,height=points[2].y-points[0].y;
    if(Math.min(width,height)<=2*roof.setback)throw Error('The setback must be smaller than half the shortest roof dimension.');
    if(Math.max(width,height)>10000&&!roof.boundary)throw Error('Maximum rectangular roof dimension is 100 m.');
    // Shifted rectangles use the existing world-coordinate outline. No equipment is translated.
    const boundary=points[0].x||points[0].y||width>10000||height>10000?points:undefined;
    return followRoofWalls(roof,{...roof,boundary,width:Math.min(width,10000),height:Math.min(height,10000)});
  }
  if(!simplePolygon(points))throw Error('Roof edges must not cross or collapse.');
  return followRoofWalls(roof,{...roof,boundary:points});
}

export function sizeRoof(roof:Roof,axis:Axis,value:number){
  if(!Number.isFinite(value)||value<=0)throw Error('Roof dimensions must be positive.');
  const {points,left,top,width,height,rectangle}=roofBox(roof);
  const resized=points.map(({x,y})=>axis==='width'
    ?{x:left+(x-left)*value/width,y}:{x,y:top+(y-top)*value/height});
  return check(roof,resized,rectangle);
}

export function dragRoof(roof:Roof,{index,edge}:Handle,delta:Vertex){
  const {points,rectangle}=roofBox(roof);
  const a=points[index],next=(index+1)%points.length,b=points[next];
  if(rectangle){
    return check(roof,points.map(({x,y})=>({
      x:x===a.x&&(!edge||a.x===b.x)?x+delta.x:x,
      y:y===a.y&&(!edge||a.y===b.y)?y+delta.y:y
    })),true);
  }
  // Move an arbitrary edge along its normal, keeping its length and slope.
  const nx=a.y-b.y,ny=b.x-a.x,t=(nx*delta.x+ny*delta.y)/(nx*nx+ny*ny);
  const offset=edge?{x:nx*t,y:ny*t}:delta;
  return check(roof,points.map((p,i)=>i===index||edge&&i===next?
    {x:p.x+offset.x,y:p.y+offset.y}:p),false);
}
