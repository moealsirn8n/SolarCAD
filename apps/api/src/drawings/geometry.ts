// Pure planar geometry shared by the editor and the drawing API. Units are cm.
export type Vertex = { x: number; y: number };
// Plan coordinates in cm. CAD vertices are in drawing space, the image rotates around its top-left.
export type PlanPath={points:Vertex[];closed:boolean;text?:string};
export type PlanLayer={name:string;hidden:boolean;locked:boolean;opacity:number;paths:PlanPath[]};
export type RoofPlan = {
  imageOffset?:Vertex; paper?:boolean; enhance?:boolean;
  imageRotationDeg?:number; cadRotationDeg?:number;
  png?:string; page:number; source?:'image'|'dxf'|'dwg'; locked?:boolean; opacity?:number; layers?:PlanLayer[]; width:number; height:number; hidden?:boolean;
  reference:number; expected:number; measured:number;
};
type Rect = Vertex & { w: number; h: number };
export const cadActions=['Site geometry','Dimensions','Layers','Panel layout','Structures','Strings','Equipment','Groups'] as const;
export type CadEntry={action:typeof cadActions[number];time:number;added:number;removed:number;modified:number};
export const kinds=['Roof face','Obstacle','Walkway','Parapet','Mounting area'] as const;
export type WallMount={wallId:string;edge:number;alongM:number;heightM:number};
export type Region={wallSupport?:string;baseOffset?:number;detached?:boolean;id:string;name:string;kind:typeof kinds[number];points:Vertex[];height:number;tilt:number;azimuth:number;margin:number;layer?:string};
export type Roof = {
  buildingHeightM?:number;
  regions?:Region[];
  loosePanelAzimuth?:number;north?:number;origin?:Vertex;
  width: number; height: number; setback: number;
  boundary?: Vertex[];
  exclusions?: Vertex[][];
  clearance?: number;
  gap?: number;
  landscape?: boolean;
};

function turn(a: Vertex, b: Vertex, c: Vertex) {
  return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
}

function onEdge(p: Vertex, a: Vertex, b: Vertex) {
  return turn(a,b,p) === 0 && (p.x-a.x)*(p.x-b.x) <= 0 && (p.y-a.y)*(p.y-b.y) <= 0;
}

function intersects(a: Vertex,b: Vertex,c: Vertex,d: Vertex) {
  return onEdge(a,c,d) || onEdge(b,c,d) || onEdge(c,a,b) || onEdge(d,a,b) ||
    (turn(a,b,c)*turn(a,b,d) < 0 && turn(c,d,a)*turn(c,d,b) < 0);
}

export function simplePolygon(points: Vertex[]) {
  const count = points.length;
  if (count < 3 || count > 60) return false;
  for (let i=0; i<count; i++) {
    const a=points[i], b=points[(i+1)%count], c=points[(i+2)%count];
    if (onEdge(a,b,c) || onEdge(c,a,b)) return false;
    for (let j=i+2; j<count; j++) {
      if (i===0 && j===count-1) continue;
      if (intersects(a,b,points[j],points[(j+1)%count])) return false;
    }
  }
  return true;
}

export function contains(p: Vertex, polygon: Vertex[]) {
  let inside=false;
  for (let i=0; i<polygon.length; i++) {
    const a=polygon[i], b=polygon[(i+1)%polygon.length];
    if ((a.y>p.y)!==(b.y>p.y) && p.x < a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y)) inside=!inside;
  }
  return inside;
}

function edgeDistance(p: Vertex,a: Vertex,b: Vertex) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}

// Clip against the open interior so a shared edge is allowed at zero clearance.
// Testing corners alone misses deeply concave notches and enclosed obstacles.
function entersPanel(a: Vertex,b: Vertex,r: Rect) {
  let first=0, last=1;
  for (const axis of ['x','y'] as const) {
    const start=r[axis], end=start+(axis==='x'?r.w:r.h);
    const delta=b[axis]-a[axis];
    if (delta===0) {
      if (a[axis]<=start || a[axis]>=end) return false;
      continue;
    }
    const t1=(start-a[axis])/delta, t2=(end-a[axis])/delta;
    first=Math.max(first,Math.min(t1,t2));
    last=Math.min(last,Math.max(t1,t2));
  }
  return first<last;
}

function breaches(r: Rect, polygon: Vertex[], distance: number, interior: boolean) {
  if (contains({x:r.x+r.w/2,y:r.y+r.h/2},polygon)!==interior) return true;
  const corners=[r,{x:r.x+r.w,y:r.y},{x:r.x+r.w,y:r.y+r.h},{x:r.x,y:r.y+r.h}];
  return polygon.some((a,i)=>{
    const b=polygon[(i+1)%polygon.length];
    if (entersPanel(a,b,r)) return true;
    if (distance===0) return false;
    const dx=Math.max(r.x-a.x,0,a.x-r.x-r.w);
    const dy=Math.max(r.y-a.y,0,a.y-r.y-r.h);
    return Math.hypot(dx,dy)<distance || corners.some(p=>edgeDistance(p,a,b)<distance-1e-8);
  });
}

export function conflict(roof:Roof,rect:Rect){
  return roof.regions?.find(r=>!['Roof face','Mounting area'].includes(r.kind)&&breaches(rect,r.points,r.margin,false));
}

export function mainOutline(r:Roof){
  return r.boundary??[{x:0,y:0},{x:r.width,y:0},{x:r.width,y:r.height},{x:0,y:r.height}];
}
export function separateBuildings(r:Roof){
  return (r.regions??[]).filter(f=>f.kind==='Roof face'&&f.detached);
}
export function footprintsOverlap(a:Vertex[],b:Vertex[]){
  return contains(a[0],b)||contains(b[0],a)||a.some((v,i)=>b.some((q,j)=>
    intersects(v,a[(i+1)%a.length],q,b[(j+1)%b.length])));
}
export function buildingIssue(r:Roof){
  const occupied=[mainOutline(r)];
  for(const f of separateBuildings(r)){
    if(f.height<=0)return 'Enter a building height above ground.';
    if(occupied.some(other=>footprintsOverlap(f.points,other)))return 'Leave a gap between buildings. Use a roof level for a raised area on the same building.';
    occupied.push(f.points);
  }
}
// In local frame coordinates an edge strictly inside the rectangle is a
// change of support, even if all four corners miss a notch or small step.
export function supportFace(roof:Roof,p:Vertex){
  let face:Region|undefined;
  for(const f of roof.regions??[]){
    if(f.kind!=='Roof face'||(!f.height&&!f.tilt&&!f.detached)||!contains(p,f.points))continue;
    if(!face||f.height>=face.height)face=f;
  }
  return face;
}
export function crossesLevel(roof:Roof,r:Rect){
  const inner={x:r.x+1e-6,y:r.y+1e-6,w:r.w-2e-6,h:r.h-2e-6};
  const face=supportFace(roof,{x:r.x+r.w/2,y:r.y+r.h/2});
  return roof.regions?.some(f=>f.kind==='Roof face'&&!f.detached&&(f.height>0||f.tilt>0)&&
    (!face||f===face||f.height>face.height||f.tilt>0)&&
    f.points.some((a,i)=>entersPanel(a,f.points[(i+1)%f.points.length],inner)));
}
// A module must fit entirely on one building, never in the space between them.
export function placementIssue(roof: Roof, rect: Rect,primaryOnly=false) {
  const { x,y,w,h }=rect;
  const { width,height,setback,boundary }=roof;
  if (boundary ? breaches(rect,boundary,setback,true) :
    x<setback || y<setback || x+w>width-setback || y+h>height-setback) {
    if(primaryOnly||!roof.regions?.some(f=>f.detached&&f.kind==='Roof face'&&!breaches(rect,f.points,f.margin,true)))return 'boundary';
  }
  if (crossesLevel(roof,rect)) return 'step';
  if (conflict(roof,rect)||roof.exclusions?.some(zone=>breaches(rect,zone,roof.clearance??0,false))) return 'exclusion';
  return null;
}
