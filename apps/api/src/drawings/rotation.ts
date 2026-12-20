import type {Vertex,Roof} from './geometry';


type Box=Vertex & {w:number;h:number};
type Frame=Box & {rotationDeg?:number};
export const middle=(r:Box)=>({x:r.x+r.w/2,y:r.y+r.h/2});
export function turn(p:Vertex,o:Vertex,degrees:number){
  const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return {x:o.x+(p.x-o.x)*c-(p.y-o.y)*s,y:o.y+(p.x-o.x)*s+(p.y-o.y)*c};
}
export function world(p:Vertex,f?:Frame){
  return f?.rotationDeg?turn(p,middle(f),f.rotationDeg):p;
}
export function svgTurn(f?:Frame){
  return f?.rotationDeg?'rotate('+f.rotationDeg+' '+(f.x+f.w/2)+' '+(f.y+f.h/2)+') ':'';
}
export function oriented(r:Box,f?:Frame){
  const c=world(middle(r),f),a=(f?.rotationDeg??0)*Math.PI/180;
  const u={x:Math.cos(a),y:Math.sin(a)},v={x:-u.y,y:u.x};
  const w=Math.abs(u.x)*r.w+Math.abs(v.x)*r.h,h=Math.abs(u.y)*r.w+Math.abs(v.y)*r.h;
  return {x:c.x-w/2,y:c.y-h/2,w,h,c,u,v,width:r.w,height:r.h};
}
type Body=ReturnType<typeof oriented>;
export function intersects(a:Body,b:Body){
  const radius=(r:Body,n:Vertex)=>(Math.abs(r.u.x*n.x+r.u.y*n.y)*r.width+Math.abs(r.v.x*n.x+r.v.y*n.y)*r.height)/2;
  return [a.u,a.v,b.u,b.v].every(n=>Math.abs((a.c.x-b.c.x)*n.x+(a.c.y-b.c.y)*n.y)<radius(a,n)+radius(b,n)-1e-7);
}
// Transform the roof into the frame's local coordinates for the exact polygon tests.
export function localRoof(roof:Roof,f?:Frame):Roof{
  if(!f?.rotationDeg)return roof;
  const o=middle(f),map=(points:Vertex[])=>points.map(p=>turn(p,o,-f.rotationDeg!));
  const {width:x,height:y}=roof;
  return {...roof,boundary:map(roof.boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}]),
    regions:roof.regions?.map(r=>({...r,points:map(r.points)})),exclusions:roof.exclusions?.map(map)};
}
