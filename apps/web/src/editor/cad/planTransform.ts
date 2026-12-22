import {mainOutline,type Roof,type RoofPlan,type Vertex} from '../../../../api/src/drawings/geometry';
import {turn} from '../../../../api/src/drawings/rotation';
import {normalize} from '../layout/rotationDrag';

const zero={x:0,y:0};

export function imageCorners(plan:RoofPlan){
  const origin=plan.imageOffset??zero,{x,y}=origin;
  return [origin,{x:x+plan.width,y},{x:x+plan.width,y:y+plan.height},{x,y:y+plan.height}]
    .map(p=>turn(p,origin,plan.imageRotationDeg??0));
}

// Use the same rigid transform for the entire sheet, even outside the roof.
// Keep vertices in drawing space so snaps and subsequent layer edits agree with the view.
export function transformPlan(plan:RoofPlan,move:(p:Vertex)=>Vertex,degrees:number):RoofPlan{
  const angle=(old=0)=>normalize(old+degrees)||undefined;
  return {...plan,
    ...(plan.png&&{imageOffset:move(plan.imageOffset??zero),imageRotationDeg:angle(plan.imageRotationDeg)}),
    ...(plan.layers&&{
      cadRotationDeg:angle(plan.cadRotationDeg),
      layers:plan.layers.map(layer=>({...layer,paths:layer.paths.map(p=>({...p,points:p.points.map(move)}))}))
    })
  };
}

// Before plans followed building moves, the imported CAD outline retained the
// original vertex order. Require a rigid match of every corner, never a best fit.
export function planAlignment(roof:Roof,plan?:RoofPlan){
  if(!plan?.layers?.length)return;
  const target=mainOutline(roof),a=target[0];
  const heading=(p:Vertex,q:Vertex)=>Math.atan2(q.y-p.y,q.x-p.x);
  const matches=(p:Vertex,i:number)=>Math.hypot(p.x-target[i].x,p.y-target[i].y)<.01;
  const far=target.reduce((best,p,i)=>Math.hypot(p.x-a.x,p.y-a.y)>Math.hypot(target[best].x-a.x,target[best].y-a.y)?i:best,0);
  let correction:{move:(p:Vertex)=>Vertex;degrees:number}|undefined;
  for(const layer of plan.layers)for(const path of layer.paths){
    const ps=path.points;
    if(!path.closed||ps.length!==target.length)continue;
    if(ps.every(matches))return;
    const origin=ps[0],degrees=(heading(a,target[far])-heading(origin,ps[far]))*180/Math.PI;
    const move=(p:Vertex)=>{
      const q=turn(p,origin,degrees);
      return {x:q.x-origin.x+a.x,y:q.y-origin.y+a.y};
    };
    if(!ps.every((p,i)=>matches(move(p),i)))continue;
    const previous=correction;
    if(previous&&!ps.every((p,i)=>matches(previous.move(p),i)))return;
    correction={move,degrees};
  }
  return correction;
}
