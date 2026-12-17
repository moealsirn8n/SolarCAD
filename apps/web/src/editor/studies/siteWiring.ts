import * as T from 'three';
import type {Scene,Module3D} from '../../../../api/src/drawings/solar';
import {dimensions,type Drawing,type Point,type Panel} from '../model';
import {cardLead} from '../electrical/inverterCard';
import {routeFor} from '../electrical/cablePaths';
import {poles,sockets,type Pole} from '../electrical/wiring';
import {wireColor} from '../electrical/wireColors';

const vec=(p:{x:number;y:number;z:number})=>new T.Vector3(p.x,p.y,p.z);
export type Run={syntheticEntry?:boolean;points:T.Vector3[];color:string;id:string;pole:Pole;path:Point[];link?:{from:string;to:string}};

// Map the drawn terminal and nearby bends to the actual underside, including reversed rows.
function underside(p:Panel,m:Module3D,q:Point){
  const {w,h}=dimensions(p);
  const [a,b,,c]=m.top.map(vec);
  const depth=Math.min(.102,Math.max(.045,Math.min(...m.top.map((v,i)=>v.z-m.feet[i].z))-.024));
  return a.clone().addScaledVector(b.sub(a),(q.x-p.x)/w)
    .addScaledVector(c.sub(a),(q.y-p.y)/h).addScaledVector(vec(m.normal),-depth);
}
function near(p:Panel,q:Point){
  const {w,h}=dimensions(p);
  return q.x>=p.x-7&&q.x<=p.x+w+7&&q.y>=p.y-7&&q.y<=p.y+h+7;
}

export function socketPosition(count:number,row:number,pole:Pole){
  const pitch=Math.min(.21,.74/count);
  return new T.Vector3((row-(count-1)/2+(pole==='positive'?.24:-.24))*pitch,-.13,.315);
}

export function siteRuns(d:Drawing,m:Scene,only=''){
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const faces=new Map(m.panels.map(p=>[p.id,p]));
  const devices=new Map(m.inverters.map(inv=>[inv.id,{inv,inputs:sockets(d,inv.id)}]));
  const runs:Run[]=[];
  const on=(p:Panel,q:Point)=>underside(p,faces.get(p.id)!,q);
  d.strings.forEach((s,i)=>{
    if(only&&s.id!==only)return;
    const color=wireColor(i);
    for(let j=1;j<s.panels.length;j++){
      const a=panels.get(s.panels[j-1]),b=panels.get(s.panels[j]);
      if(!a||!b)continue;
      const route=routeFor(s,a,b,j-1);
      const from=on(a,route[0]),to=on(b,route.at(-1)!);
      const points=route.map((q,k)=>k===0?from:k===route.length-1?to:
        near(a,q)?on(a,q):near(b,q)?on(b,q):new T.Vector3(q.x/100,-q.y/100,(from.z+to.z)/2));
      runs.push({points,color,id:s.id,pole:'positive',path:route,link:{from:a.id,to:b.id}});
    }
    const device=s.inverter&&devices.get(s.inverter);
    if(!device)return;
    const {inv,inputs}=device;
    const row=inputs.findIndex(input=>input.mppt===s.mppt&&input.slot===(s.port??1));
    if(row<0)return;
    for(const pole of poles){
      const p=panels.get(s.panels[pole==='positive'?s.panels.length-1:0]);
      const route=cardLead(d,s,pole);
      if(!p||!route.length)continue;
      const to=vec(inv.center).add(socketPosition(inputs.length,row,pole));
      const from=on(p,route[0]);
      // The plan symbol has stacked sockets. The cabinet has a horizontal gland plate.
      // Give each pole its own approach to the cabinet instead of doubling back along the card.
      const z=inv.center.z+(pole==='positive'?.155:.095);
      const lane=row*2+Number(pole==='positive'),count=inputs.length*2;
      const pitch=Math.min(.103,.92/count);
      const right=from.x<inv.center.x;
      const reach=right?lane:count-1-lane;
      const approach=to.y-.17-reach*pitch;
      // Keep a matching plan segment for each draggable 3D segment. The last
      // bend returns to the schematic port in 2D and the gland plate here.
      const path=[route[0]],port=route.at(-1)!;
      const custom=s[pole];
      let entry:Point|undefined;
      if(custom?.length){
        const last=custom.at(-1)!,prev=custom.at(-2);
        const stub=prev&&prev.x===last.x&&(last.y===port.y||(last.y-prev.y)*(-approach*100-last.y)<0);
        if(stub)entry=last;
        path.push(...(stub?custom.slice(0,-1):custom));
      }else{
        const {h}=dimensions(p);
        const south=p.landscape?(pole==='positive')!==!!p.flipped:pole==='positive';
        const y=p.y+(south?h+6:-6);
        const x=+(100*(inv.center.x+(right?-1:1)*(.55+(count-1-reach)*pitch))).toFixed(4);
        if(!p.landscape)path.push(route[1]);
        path.push({x:path.at(-1)!.x,y},{x,y});
      }
      const points=path.map((q,i)=>!i?from:i===1&&near(p,q)?on(p,q):new T.Vector3(q.x/100,-q.y/100,z));
      path.push(entry??{x:path.at(-1)!.x,y:port.y},port);
      points.push(new T.Vector3(points.at(-1)!.x,approach,z),new T.Vector3(to.x,approach,z),
        new T.Vector3(to.x,to.y,z),to);
      runs.push({points,color,path,id:s.id,pole,syntheticEntry:!!custom?.length&&!entry});
    }
  });
  return runs;
}

// Two instanced draws plus a translucent pass behind panels keep dense arrays readable.
// Wiring is a display layer, excluded from solar calculations, shadow casting and object picking.
export function siteWiring(d:Drawing,m:Scene,only=''){
  const group=new T.Group();
  const runs=siteRuns(d,m,only);
  // A moving link can gain two elbows as its ends leave alignment.
  const size=runs.reduce((n,r)=>n+r.points.length+4,0);
  if(!size)return {runs,object:group,update:(_d:Drawing,_m:Scene)=>{}};
  const tubes=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,8),new T.MeshBasicMaterial(),size);
  const joints=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshBasicMaterial(),size);
  const axis=new T.Vector3(0,1,0),rotation=new T.Quaternion(),matrix=new T.Matrix4();
  function draw(runs:Run[]){
    let lines=0,dots=0;
    for(const {points,color} of runs){
      const ink=new T.Color(color);
      for(const [i,b] of points.entries()){
        const end=!i||i===points.length-1;
        const r=end?.036:.019;
        joints.setMatrixAt(dots,matrix.makeScale(r,r,r).setPosition(b));
        joints.setColorAt(dots++,ink);
        if(!i)continue;
        const a=points[i-1],delta=b.clone().sub(a),length=delta.length();
        if(length<1e-5)continue;
        rotation.setFromUnitVectors(axis,delta.normalize());
        tubes.setMatrixAt(lines,matrix.compose(a.clone().lerp(b,.5),rotation,new T.Vector3(.019,length,.019)));
        tubes.setColorAt(lines++,ink);
      }
    }
    tubes.count=lines;joints.count=dots;
    for(const mesh of [tubes,joints]){
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  }
  draw(runs);
  for(const mesh of [tubes,joints]){
    const behind=new T.InstancedMesh(mesh.geometry,new T.MeshBasicMaterial({
      transparent:true,opacity:.82,depthFunc:T.GreaterDepth,depthWrite:false
    }),mesh.count);
    behind.instanceMatrix=mesh.instanceMatrix;
    behind.instanceColor=mesh.instanceColor;
    mesh.frustumCulled=false;behind.frustumCulled=false;
    group.add(mesh,behind);
  }
  return {runs,object:group,update(next:Drawing,scene:Scene){
    draw(siteRuns(next,scene,only));
    for(const [i,mesh] of [tubes,joints].entries()){
      const ghost=group.children[i*2+1] as T.InstancedMesh;
      ghost.count=mesh.count;ghost.instanceColor=mesh.instanceColor;
    }
  }};
}
