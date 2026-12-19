import {outputId} from '../../../../api/src/drawings/topology';
import {cabinetPaths,cabinets} from '../../../../api/src/drawings/plan-geometry';
import * as T from 'three';
import type {Scene,Module3D} from '../../../../api/src/drawings/solar';
import {trayPoints,trayKey} from '../electrical/trays';
import {laneStart} from '../electrical/traySections';
import {trayChannel} from './trayChannel';
import {dimensions,type CableTray,type Drawing,type Point,type Panel} from '../model';
import {cardLead} from '../electrical/inverterCard';
import {routeFor} from '../electrical/cablePaths';
import {poles,sockets,type Pole} from '../electrical/wiring';
import {deckPoint} from './deckPoint';
import {wireColor} from '../electrical/wireColors';

const vec=(p:{x:number;y:number;z:number})=>new T.Vector3(p.x,p.y,p.z);
type Shared={tray:CableTray;index:number;slot:number;center:T.Vector3[]};
export type Run={shared?:Shared;syntheticEntry?:boolean;tray:boolean;plan:Point[];sections:T.Vector3[];points:T.Vector3[];color:string;id:string;pole:Pole;path:Point[];link?:{from:string;to:string}};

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

export function routeLength(points:T.Vector3[]){
  let length=0;
  for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1]);
  return length;
}

// The editable sections correspond one-to-one to the plan. The physical
// centreline also includes risers, tilt offsets and the cabinet termination.
function trayRun(m:Scene,path:Point[],from:T.Vector3,to:T.Vector3,entry?:{tray:CableTray;slot:number}){
  const sections=path.map(p=>{
    const foot=deckPoint(p,m.solids);
    foot.z+=.055;
    return foot;
  });
  function riser(end:T.Vector3,foot:T.Vector3){
    return [end,new T.Vector3(end.x,end.y,foot.z),new T.Vector3(foot.x,end.y,foot.z)];
  }
  let shared:Shared|undefined;
  const physical=[...sections];
  if(entry){
    const {tray,slot}=entry;
    const index=laneStart(tray,slot,path);
    if(index>=0){
      const center=trayPoints(tray).map(p=>{
        const q=deckPoint(p,m.solids);
        q.z+=tray.baseCm/100+.023;
        return q;
      });
      shared={tray,index,slot,center};
      const reverse=tray.members[slot].reverse;
      const elevated=center.map((_,k)=>{
        const q=sections[index+k].clone();
        q.z=center[reverse?center.length-1-k:k].z;
        return q;
      });
      sections.splice(index,center.length,...elevated);
      // A single riser at each end, never a drop at intermediate turns.
      physical.splice(index+1,center.length-2,...elevated);
    }
  }
  const points=[...riser(from,sections[0]),...physical,...riser(to,sections.at(-1)!).reverse()]
    .filter((p,i,list)=>!i||p.distanceToSquared(list[i-1])>1e-14);
  return {tray:true,sections,points,shared};
}

// An unmounted panel keeps its original direct lead and cabinet approach.
function directLead(path:Point[],from:T.Vector3,to:T.Vector3,approach:number,z:number,p:Panel,face:Module3D){
  const points=path.map((q,i)=>!i?from:i===1&&near(p,q)?underside(p,face,q):new T.Vector3(q.x/100,-q.y/100,z));
  points.push(new T.Vector3(points.at(-1)!.x,approach,z),new T.Vector3(to.x,approach,z),
    new T.Vector3(to.x,to.y,z),to);
  return {tray:false,sections:points,points};
}

function cabinetTerminals(d:Drawing,m:Scene){
  return new Map(cabinets(d).map(b=>{
    const point=deckPoint({x:b.x+b.w/2,y:b.y+b.h/2},m.solids);
    point.z+=.35;
    return [b.id,point] as const;
  }));
}

// Keep trunk runs out of the string bend picker. Each combined output is drawn once.
function trunks(d:Drawing,m:Scene,only:string):Run[]{
  const boxes=cabinetTerminals(d,m);
  const selected=d.strings.find(s=>s.id===only);
  return cabinetPaths(d).flatMap(r=>{
    if(only&&(!selected||r.ac||outputId(selected,d.engineering)!==r.feed))return [];
    const inv=m.inverters.find(v=>v.id===r.inverter);
    const box=boxes.get(r.cabinet);
    if(!inv||!box)return [];
    const end=vec(inv.center).add(new T.Vector3(r.ac?.34:-.34,0,.35));
    const path=r.points;
    const geometry=trayRun(m,path,r.ac?end:box,r.ac?box:end);
    return [{...geometry,id:r.feed,path,plan:path,pole:'positive' as const,color:r.ac?'#bd99ff':'#44dbc7'}];
  });
}

export function siteRuns(d:Drawing,m:Scene,only=''){
  const boxes=cabinetTerminals(d,m);
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const faces=new Map(m.panels.map(p=>[p.id,p]));
  const devices=new Map(m.inverters.map(inv=>[inv.id,{inv,inputs:sockets(d,inv.id)}]));
  const shared=new Map(d.cableTrays?.flatMap(tray=>tray.members.map((m,slot)=>[trayKey(m),{tray,slot}] as const)));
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
      // Only crossings between two mounted frames use a tray. Preserve the
      // existing underside path for every same-frame and free-panel jumper.
      const crossing=a.structureId&&b.structureId&&a.structureId!==b.structureId;
      const geometry=crossing?trayRun(m,route,from,to,shared.get(s.id+'/'+a.id)):{tray:false,sections:points,points};
      runs.push({...geometry,color,id:s.id,pole:'positive',plan:route,path:route,link:{from:a.id,to:b.id}});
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
      const box=s.combiner&&boxes.get(s.combiner.id);
      if(box){
        const stop=box.clone().add(new T.Vector3(pole==='positive'?.04:-.04,0,0));
        const geometry=trayRun(m,route,from,stop,shared.get(s.id+'/'+pole));
        runs.push({...geometry,color,plan:route,path:route,id:s.id,pole});
        continue;
      }
      // The plan symbol has stacked sockets. The cabinet has a horizontal gland plate.
      // Give each pole its own approach to the cabinet instead of doubling back along the card.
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
      const end=entry??{x:path.at(-1)!.x,y:port.y};
      const geometry=p.structureId?
        trayRun(m,[...path,{x:end.x,y:-approach*100},{x:to.x*100,y:-approach*100},{x:to.x*100,y:-to.y*100}],from,to,shared.get(s.id+'/'+pole)):
        directLead(path,from,to,approach,inv.center.z+(pole==='positive'?.155:.095),p,faces.get(p.id)!);
      path.push(end,port);
      runs.push({...geometry,color,plan:route,path,id:s.id,pole,syntheticEntry:!!custom?.length&&!entry});
    }
  });
  return runs;
}

// Open steel channels. The base sits under the cable, with a raised lip on
// either side. Rotate the channel upright on the vertical drops too.
function trayMesh(size:number){
  const section=new T.Shape();
  section.moveTo(-.044,-.023);
  for(const [x,y] of [[.044,-.023],[.044,.019],[.032,.019],[.032,.014],[.04,.014],[.04,-.018],[-.04,-.018],[-.04,.014],[-.032,.014],[-.032,.019],[-.044,.019]])
    section.lineTo(x,y);
  section.closePath();
  const shape=new T.ExtrudeGeometry(section,{depth:1,bevelEnabled:false});
  shape.translate(0,0,-.5);
  // A darker bed keeps the coloured conductor legible between the silver edges.
  const vertices=shape.getAttribute('position'),colors=new Float32Array(vertices.count*3);
  const bed=new T.Color(0x46596c),steel=new T.Color(0xb3c5d3);
  for(let i=0;i<vertices.count;i++){
    (vertices.getY(i)<-.014?bed:steel).toArray(colors,3*i);
  }
  shape.setAttribute('color',new T.BufferAttribute(colors,3));
  const mesh=new T.InstancedMesh(shape,new T.MeshStandardMaterial({vertexColors:true,metalness:.46,roughness:.42}),size);
  mesh.name='DC cable trays';
  mesh.frustumCulled=false;
  const matrix=new T.Matrix4(),across=new T.Vector3(),up=new T.Vector3();
  function place(index:number,mid:T.Vector3,dir:T.Vector3,length:number,shared?:CableTray){
    if(Math.abs(dir.z)>.999)across.set(1,0,0);
    else across.set(-dir.y,dir.x,0).normalize();
    up.crossVectors(dir,across).normalize();
    const w=shared?shared.widthMm/88:1,h=shared?shared.heightMm/42:1;
    const origin=shared?mid.clone().addScaledVector(up,.023*(h-1)):mid;
    matrix.makeBasis(across,up,dir).scale(new T.Vector3(w,h,length+.006)).setPosition(origin);
    mesh.setMatrixAt(index,matrix);
  }
  return {mesh,place};
}

// Share transform and colour buffers with the hidden-line pass. Tray wiring
// behind a cabinet or module is dimmed more than the usual panel jumpers.
function wireLayer(group:T.Group,size:number,tray:boolean){
  function pair(geometry:T.BufferGeometry){
    const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial(),size);
    const ghost=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({
      transparent:true,opacity:tray?.28:.82,depthFunc:T.GreaterDepth,depthWrite:false
    }),0);
    ghost.instanceMatrix=mesh.instanceMatrix;
    mesh.frustumCulled=false;ghost.frustumCulled=false;
    group.add(mesh,ghost);
    return {mesh,update(count:number){
      mesh.count=ghost.count=count;
      mesh.instanceMatrix.needsUpdate=true;
      ghost.instanceColor=mesh.instanceColor;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }};
  }
  const tubes=pair(new T.CylinderGeometry(1,1,1,8));
  const joints=pair(new T.SphereGeometry(1,8,6));
  const channel=tray?trayMesh(size):undefined;
  let turns:ReturnType<typeof trayChannel>|undefined;
  if(channel)group.add(channel.mesh);
  const axis=new T.Vector3(0,1,0),rotation=new T.Quaternion(),matrix=new T.Matrix4();
  const radius=tray?.013:.019;
  return (runs:Run[])=>{
    let lines=0,dots=0,channels=0;
    const built=new Set<string>();
    for(const {points,color,shared,sections} of runs){
      if(shared&&channel&&!built.has(shared.tray.id)){
        built.add(shared.tray.id);
        if(shared.center.length>2){
          // At most 100 trays with 61 sections each. Allocate on first use only.
          turns??=trayChannel(group,Math.min(size,6100));
          turns.sweep(shared.tray,shared.center);
        }
        else{
          const [a,b]=shared.center,direction=b.clone().sub(a),length=direction.length();
          channel.place(channels++,a.clone().lerp(b,.5),direction.normalize(),length,shared.tray);
        }
      }
      let bundledIndex=shared?.index??-1;
      const ink=new T.Color(color);
      for(const [i,b] of points.entries()){
        const end=!i||i===points.length-1;
        const r=end?(tray?.025:.036):radius;
        joints.mesh.setMatrixAt(dots,matrix.makeScale(r,r,r).setPosition(b));
        joints.mesh.setColorAt(dots++,ink);
        if(!i)continue;
        const a=points[i-1],delta=b.clone().sub(a),length=delta.length();
        if(length<1e-5)continue;
        rotation.setFromUnitVectors(axis,delta.normalize());
        const mid=a.clone().lerp(b,.5);
        const bundled=shared&&bundledIndex<shared.index+shared.center.length-1&&
          a.distanceToSquared(sections[bundledIndex])<1e-12&&b.distanceToSquared(sections[bundledIndex+1])<1e-12;
        if(bundled)bundledIndex++;
        if(channel&&!bundled)channel.place(channels++,mid,delta,length);
        tubes.mesh.setMatrixAt(lines,matrix.compose(mid,rotation,new T.Vector3(radius,length,radius)));
        tubes.mesh.setColorAt(lines++,ink);
      }
    }
    if(channel){channel.mesh.count=channels;channel.mesh.instanceMatrix.needsUpdate=true;}
    turns?.finish();
    tubes.update(lines);joints.update(dots);
  };
}

// Wiring is a display layer, excluded from solar calculations and shadow casting.
export function siteWiring(d:Drawing,m:Scene,only=''){
  const group=new T.Group();
  const runs=siteRuns(d,m,only);
  function layer(tray:boolean){
    let capacity=0,paint:ReturnType<typeof wireLayer>|undefined;
    const root=new T.Group();
    group.add(root);
    return (all:Run[])=>{
      const list=all.filter(r=>r.tray===tray);
      const count=list.reduce((n,r)=>n+r.points.length,0);
      // A live drag can add elbows or turn a link into a crossing.
      if(count>capacity){
        for(const mesh of root.children as T.Mesh<T.BufferGeometry,T.Material>[]){
          if(mesh instanceof T.InstancedMesh)mesh.dispose();
          mesh.material.dispose();mesh.geometry.dispose();
        }
        root.clear();
        capacity=count+Math.max(12,list.length*2);
        paint=wireLayer(root,capacity,tray);
      }
      paint?.(list);
    };
  }
  const links=layer(false),trays=layer(true);
  links(runs);trays([...runs,...trunks(d,m,only)]);
  return {runs,object:group,update(next:Drawing,scene:Scene){
    const preview=siteRuns(next,scene,only);
    links(preview);trays([...preview,...trunks(next,scene,only)]);
  }};
}
