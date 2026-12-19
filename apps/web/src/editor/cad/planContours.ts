import {simplePolygon,type Vertex} from '../../../../api/src/drawings/geometry';

export type Cell={id:number;start:number;left:number;right:number;top:number;bottom:number;area:number};
export type Mask={data:Int32Array;width:number;height:number};

// Find connected areas of paper between strokes. The outermost paper and open outlines
// reach the raster edge and are deliberately excluded from the candidates.
export function components(mask:Mask,visit:(cell:Cell)=>void){
  const {data,width:w,height:h}=mask;
  const queue=new Int32Array(data.length);
  let id=1;
  for(let start=0;start<data.length;start++){
    if(data[start])continue;
    let left=w,right=0,top=(start/w)|0,bottom=0,area=1;
    data[start]=++id;
    queue[0]=start;
    for(let i=0;i<area;i++){
      const p=queue[i],x=p%w,y=(p/w)|0;
      if(x<left)left=x;
      if(x>right)right=x;
      if(y>bottom)bottom=y;
      if(x>0&&!data[p-1]){queue[area++]=p-1;data[p-1]=id;}
      if(x<w-1&&!data[p+1]){queue[area++]=p+1;data[p+1]=id;}
      if(y>0&&!data[p-w]){queue[area++]=p-w;data[p-w]=id;}
      if(y<h-1&&!data[p+w]){queue[area++]=p+w;data[p+w]=id;}
    }
    if(left&&top&&right<w-1&&bottom<h-1&&area>=12)visit({id,start,left,right,top,bottom,area});
  }
}

const dx=[1,0,-1,0],dy=[0,1,0,-1];
const rightX=[0,-1,-1,0],rightY=[0,0,-1,-1];
// Follow pixel edges clockwise with the selected component on the right.
// Start at its uppermost pixel so enclosed holes never enter the outer contour.
function loop({width:w,data}:Mask,{start,id}:Cell){
  const x0=start%w,y0=Math.floor(start/w);
  let x=x0,y=y0,dir=0;
  const points=[{x,y}];
  for(let length=0;length<100000;length++){
    x+=dx[dir];y+=dy[dir];
    if(x===x0&&y===y0)return points;
    const prev=dir;
    for(const turn of [1,0,3]){
      const d=(prev+turn)%4;
      const inner=(y+rightY[d])*w+x+rightX[d];
      if(data[inner]===id&&data[inner+dy[d]-dx[d]*w]!==id){dir=d;break;}
    }
    if(prev!==dir)points.push({x,y});
  }
  return [];
}

function simplify(points:Vertex[],epsilon:number){
  const n=points.length;
  if(n<4)return points;
  const keep=new Uint8Array(n);
  const stack=[[0,n]];
  keep[0]=1;
  let count=1;
  while(stack.length){
    const [s,e]=stack.pop()!,a=points[s],b=points[e%n];
    const x=b.x-a.x,y=b.y-a.y,len=x*x+y*y;
    let far=epsilon*epsilon,index=-1;
    for(let i=s+1;i<e;i++){
      const u=points[i].x-a.x,v=points[i].y-a.y;
      const t=len?Math.min(1,Math.max(0,(u*x+v*y)/len)):0;
      const dist=(u-x*t)**2+(v-y*t)**2;
      if(dist>far){index=i;far=dist;}
    }
    if(index!==-1){
      if(++count>60)return [];
      keep[index]=1;stack.push([s,index],[index,e]);
    }
  }
  return points.filter((_,i)=>keep[i]);
}

export function contour(mask:Mask,cell:Cell,tolerance:number){
  const raw=loop(mask,cell);
  for(const factor of [1,1.7,3,5]){
    const points=simplify(raw,tolerance*factor);
    if(!simplePolygon(points))continue;
    // Correct only tiny raster stair steps on nearly horizontal/vertical edges.
    const aligned=points.map(p=>({...p}));
    for(let i=0;i<aligned.length;i++){
      const a=aligned[i],b=aligned[(i+1)%aligned.length];
      if(Math.abs(a.x-b.x)<=2&&Math.abs(a.y-b.y)>10)a.x=b.x=(a.x+b.x)/2;
      if(Math.abs(a.y-b.y)<=2&&Math.abs(a.x-b.x)>10)a.y=b.y=(a.y+b.y)/2;
    }
    return simplePolygon(aligned)?aligned:points;
  }
}
