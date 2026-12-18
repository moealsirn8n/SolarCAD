type Point={x:number;y:number};
type TrayPath={a:Point;b:Point;bends?:Point[]};
type RoutedTray=TrayPath&{members:{reverse:boolean}[]};

export const trayPoints=(t:TrayPath)=>[t.a,...t.bends??[],t.b];
export const samePoint=(a?:Point,b?:Point)=>!!a&&!!b&&Math.abs(a.x-b.x)<1e-6&&Math.abs(a.y-b.y)<1e-6;

// A single side follows the path around each corner. Intersect the two
// offset lines, keeping the original lane order on legacy straight trays.
export function offsetPath(path:Point[],distance:number){
  const first=path[0],next=path[1];
  const offset=distance*(next.x===first.x?Math.sign(first.y-next.y):Math.sign(next.x-first.x));
  const normals=path.slice(1).map((p,i)=>({
    x:Math.sign(path[i].y-p.y),y:Math.sign(p.x-path[i].x)
  }));
  return path.map((p,i)=>{
    const a=normals[i-1],b=normals[i];
    return {x:p.x+offset*(a?.x||b?.x||0),y:p.y+offset*(a?.y||b?.y||0)};
  });
}
export function lane(t:RoutedTray,i:number){
  const points=offsetPath(trayPoints(t),(i-(t.members.length-1)/2)*3);
  return t.members[i].reverse?points.reverse():points;
}

export function trayError(t:TrayPath&{widthMm:number}){
  const path=trayPoints(t);
  if(path.length>62)return 'A tray can have up to 60 bends.';
  const half=t.widthMm/20;
  const left=offsetPath(path,half),right=offsetPath(path,-half);
  for(const [i,b] of path.slice(1).entries()){
    const a=path[i],prev=path[i-1];
    const axis=a.y===b.y?'x':'y';
    const delta=b[axis]-a[axis];
    if((a.x!==b.x&&a.y!==b.y)||Math.abs(delta)<1)
      return 'Keep each tray section horizontal or vertical and at least 1 cm long.';
    if(prev&&(a[axis]-prev[axis])*delta<0)return 'A tray cannot turn back on itself.';
    if([left,right].some(edge=>(edge[i+1][axis]-edge[i][axis])*delta<=0))
      return 'Leave more space between bends or reduce the tray width.';
  }
}
