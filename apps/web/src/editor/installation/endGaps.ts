import type {wallEdges} from '../../../../api/src/drawings/solar';

export type Face=ReturnType<typeof wallEdges>[number];
export type GapEntry={side:'left'|'right';value:string;unit:'m'|'cm'};

// Looking straight at the mounting face, its vertex order can run either way.
export function faceDirection(f:Face){
  return Math.sign((f.a.x-f.b.x)*f.normal.y+(f.b.y-f.a.y)*f.normal.x);
}
export function endGaps(face:Face,width:number,along:number){
  const length=face.length*100;
  const leftCentre=faceDirection(face)>0?along:length-along;
  return {left:leftCentre-width/2,right:length-leftCentre-width/2};
}

// Trace straight through the wall. On an L-shaped wall the return and
// its end cap must never be mistaken for the back of the selected side.
export function oppositeFace(edges:Face[],face:Face,width:number,along:number){
  if(width<=0||along<width/2||along+width/2>face.length*100+1e-6)return;
  const {a,b,normal:n,length}=face;
  const x=a.x+(b.x-a.x)*along/(length*100),y=a.y+(b.y-a.y)*along/(length*100);
  let nearest=Infinity,back:{edge:number;along:number;thickness:number}|undefined;
  for(const e of edges){
    if(e===face)continue;
    const dx=(e.b.x-e.a.x)/e.length,dy=(e.b.y-e.a.y)/e.length;
    const cross=n.x*dy-n.y*dx;
    if(Math.abs(cross)<1e-8)continue;
    const depth=((x-e.a.x)*dy-(y-e.a.y)*dx)/cross;
    const offset=((y-e.a.y)*n.x-(x-e.a.x)*n.y)/cross;
    if(depth<=1e-8||depth>=nearest||offset<0||offset>e.length)continue;
    nearest=depth;
    back=undefined;
    if(e.normal.x*n.x+e.normal.y*n.y>-.999999||Math.min(offset,e.length-offset)*100+1e-6<width/2)continue;
    back={edge:e.edge,along:Math.max(width/2,offset*100),thickness:depth*100};
  }
  return back;
}
export function fromGap(face:Face,width:number,entry:GapEntry){
  const offset=Number(entry.value)*(entry.unit==='m'?100:1)+width/2;
  return (entry.side==='left')===(faceDirection(face)>0)?offset:face.length*100-offset;
}
export function validGap(face:Face,width:number,entry?:GapEntry,margin=0){
  if(!entry)return true;
  const gap=Number(entry.value)*(entry.unit==='m'?100:1);
  return entry.value!==''&&gap>=margin&&gap<=face.length*100-width-margin+1e-7;
}
