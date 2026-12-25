import {optimizerPaths} from '../electrical/optimizerPaths';
import {middle,turn} from '../../../../api/src/drawings/rotation';
import {planRoute} from '../electrical/cablePaths';
import {cableInk,cableSpec} from '../electrical/cableSpecs';
import {offsetPath} from '../../../../api/src/drawings/trayGeometry';
import {earthPoints} from './earthPoints';
import {earthFrames,earthSlots,earthLinks} from '../../../../api/src/drawings/passages';
import {outputId} from '../../../../api/src/drawings/topology';
import {cabinetPaths,cabinets} from '../../../../api/src/drawings/plan-geometry';
import * as T from 'three';
import {wallEdges,type Scene,type Module3D} from '../../../../api/src/drawings/solar';
import {trayPoints,trayKey} from '../electrical/trays';
import {laneStart} from '../electrical/traySections';
import {trayChannel} from './trayChannel';
import {dimensions,type CableTray,type Drawing,type Point,type Panel} from '../model';
import {cardLead} from '../electrical/inverterCard';

import {poles,sockets,type Pole} from '../electrical/wiring';
import {followWalls,followsDifferentDecks,compactPoints} from './wallRoutes';
import {sleeveMesh} from './sleeveMesh';
import {routePassages,type Crossing} from './passages';
import {deckPoint} from './deckPoint';
import {wireColor} from '../electrical/wireColors';

const vec=(p:{x:number;y:number;z:number})=>new T.Vector3(p.x,p.y,p.z);
type Shared={tray:CableTray;index:number;slot:number;center:T.Vector3[];legs:T.Vector3[][];stepped:boolean};
type Drop={id:string;top:T.Vector3;bottom:T.Vector3;normal:T.Vector3;widthMm:number;heightMm:number;lane:T.Vector3};
export type Conduit={roof:Point[];wall:T.Vector3[];tangent:T.Vector3;minOffset:number;maxOffset:number;id:string;radius:number;start:T.Vector3;stop:T.Vector3};
export type Run={containment?:boolean;radiusM?:number;conduit?:Conduit;drop?:Drop;stripeColor?:string;openings?:Set<string>;sleeved?:Map<T.Vector3,number>;feed?:string;feedName?:string;legs?:T.Vector3[][];bundled?:Set<T.Vector3>;shared?:Shared;syntheticEntry?:boolean;tray:boolean;plan:Point[];sections:T.Vector3[];points:T.Vector3[];color:string;id:string;pole:Pole;path:Point[];link?:{from:string;to:string}};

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

type CaseSize={width:number;depth:number};
export function socketPitch(count:number,size:CaseSize){
  return Math.min(.21,.74/count,size.width*.0086/count);
}
export function socketPosition(count:number,row:number,pole:Pole,size:CaseSize){
  const pitch=socketPitch(count,size);
  return new T.Vector3((row-(count-1)/2+(pole==='positive'?.24:-.24))*pitch,-Math.min(.13,size.depth*.003),.315);
}

export function routeLength(points:T.Vector3[]){
  let length=0;
  for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1]);
  return length;
}

// The editable sections correspond one-to-one to the plan. The physical
// centreline also includes risers, tilt offsets and the cabinet termination.
function trayRun(m:Scene,path:Point[],from:T.Vector3,to:T.Vector3,entry?:{tray:CableTray;slot:number;earthIndex?:number}){
  const sections=path.map(p=>{
    const foot=deckPoint(p,m.solids);
    foot.z+=.055;
    return foot;
  });
  function riser(end:T.Vector3,foot:T.Vector3){
    return [end,new T.Vector3(end.x,end.y,foot.z),new T.Vector3(foot.x,end.y,foot.z)];
  }
  let shared:Shared|undefined;
  const feet=[...sections];
  if(entry){
    const {tray,slot}=entry;
    const index=entry.earthIndex??laneStart(tray,slot,path);
    if(index>=0){
      const center=trayPoints(tray).map(p=>{
        const q=deckPoint(p,m.solids);
        q.z+=tray.baseCm/100+.023;
        return q;
      });
      const legs=center.slice(1).map((q,k)=>followWalls(m.solids,center[k],q,tray.baseCm/100+.023));
      shared={tray,index,slot,center,legs,stepped:legs.some(v=>v.length>2)};
      const elevated=center.map((_,k)=>{
        const q=sections[index+k].clone();
        q.z+=tray.baseCm/100+.023-.055;
        return q;
      });
      sections.splice(index,center.length,...elevated);
    }
  }
  const physical:T.Vector3[]=[],legs:T.Vector3[][]=[];
  const bundled=new Set<T.Vector3>();
  for(let i=0;i<sections.length-1;i++){
    const inside=shared&&i>=shared.index&&i<shared.index+shared.center.length-1;
    const [a,b]=inside?[sections[i],sections[i+1]]:[feet[i],feet[i+1]];
    const line=followWalls(m.solids,a,b,inside&&shared?shared.tray.baseCm/100+.023:.055);
    if(inside)line.slice(1).forEach(v=>bundled.add(v));
    legs.push(line);physical.push(...line);
  }
  const points=compactPoints([...riser(from,feet[0]),...physical,...riser(to,feet.at(-1)!).reverse()]);
  return {tray:true,sections,points,shared,legs,bundled};
}

const cabinetPoint=(inv:Scene['inverters'][number],delta:T.Vector3)=>
  vec(inv.center).add(delta.applyAxisAngle(new T.Vector3(0,0,1),inv.angle));

// Work in the wall's local coordinates so all facades use the same underside approach.
function facade(d:Drawing,m:Scene,inv:Scene['inverters'][number],end:T.Vector3,source:Point,round?:CableTray){
  const n=vec(inv.mount!.normal);
  const at=end.clone().addScaledVector(n,-end.clone().sub(vec(inv.mount!.anchor)).dot(n));
  const tangent=new T.Vector3(-n.y,n.x,0);
  const local=end.clone().sub(vec(inv.center)).dot(tangent);
  const equipment=d.inverters.find(v=>v.id===inv.id)!;
  const wall=equipment.wallMount!;
  const solid=m.solids.find(v=>v.id===wall.wallId)!;
  const face=wallEdges(solid)[wall.edge];
  const limits=[face.a,face.b].map(p=>vec(p).sub(at).dot(tangent)+local);
  const left=-Math.min(...limits),right=Math.max(...limits);
  const leads=d.strings.filter(s=>s.inverter===inv.id&&!s.combiner);
  const ids=new Set(leads.map(s=>s.id));
  // Every conductor to this cabinet shares a single drop. Choose the largest
  // incoming group so a filter or a later earth edit cannot switch sides.
  const groups=(d.cableTrays??[]).map(tray=>({tray,members:tray.members.filter(r=>!r.from&&ids.has(r.stringId))}))
    .filter(g=>g.members.length).sort((a,b)=>b.members.length-a.members.length);
  const group=groups[0],tray=group?.tray;
  const tail=tray&&(group.members[0].reverse?tray.a:tray.b);
  const preferred=tail?new T.Vector3(tail.x/100,-tail.y/100,0).sub(vec(inv.center)).dot(tangent):0;
  const count=2*leads.length+Number(d.cableFit?.inverter===inv.id);
  const width=Math.min(Math.max(.06,Math.max(right,left)-.47),Math.max(.12,.03*count+.02,(tray?.widthMm??0)/1000));
  const min=.46+width/2;
  const want=preferred?Math.sign(preferred):right>=left?1:-1;
  const side=(want>0?right:left)>=min+width/2?want:-want;
  const room=side>0?right:left;
  const center=side*Math.max(0,Math.min(room-width/2-.005,Math.max(min,Math.abs(preferred))));
  const lane=round?0:T.MathUtils.clamp(local/.8,-.5,.5)*(width-.032);
  at.addScaledVector(tangent,center+lane-local);
  const exterior=(source.x/100-at.x)*n.x+(-source.y/100-at.y)*n.y>0;
  const inside=at.clone().addScaledVector(n,exterior ? .055 : -.015);
  const edge=at.clone().addScaledVector(n,round?round.sleeveRadiusMm!/1000+.005:.055);
  const low=Math.max(inv.mount!.base+.02,round?inv.center.z+.065:end.z-.25+side*local*.12);
  edge.z=low;
  const under=end.clone();under.z=low;
  // Stay against the facade until directly beneath this gland.
  const turn=edge.clone().addScaledVector(tangent,local-center-lane);
  const bottom=edge.clone().addScaledVector(tangent,-lane);
  bottom.z=Math.max(inv.mount!.base+.02,inv.center.z+.315-.20);
  const drop:Drop={id:inv.id,bottom,top:bottom.clone(),normal:n,widthMm:width*1000,heightMm:tray?.heightMm??60,lane:edge};
  const margin=(round?.sleeveRadiusMm??0)/1000;
  const minOffset=Math.min(0,-left-center+margin),maxOffset=Math.max(0,right-center-margin);
  return {tangent,minOffset,maxOffset,landing:{x:inside.x*100,y:-inside.y*100},edge,turn,under,drop};
}
function wallEnd(d:Drawing,m:Scene,path:Point[],start:T.Vector3,end:T.Vector3,inv:Scene['inverters'][number],entry?:{tray:CableTray;slot:number;earthIndex?:number}){
  const t=entry?.tray;
  const round=t?.sleeveRadiusMm?t:undefined;
  let join:T.Vector3|undefined;
  if(round&&entry){
    const at=entry.earthIndex??laneStart(round,entry.slot,path);
    if(at>=0){
      const last=at+trayPoints(round).length-1;
      const reverse=entry.earthIndex!=null?!!earthSlots(d,round.id)[entry.slot-round.members.length]?.reverse:round.members[entry.slot].reverse;
      const exit=reverse?round.a:round.b;
      path=[...path.slice(0,last+1),exit];
      join=deckPoint(exit,m.solids);join.z+=.055;
    }
  }
  const {landing,edge,turn,under,drop,tangent,minOffset,maxOffset}=facade(d,m,inv,end,path.at(-1)!,join?round:undefined);
  const last=path.at(-1)!;
  const exitIndex=path.length-1;
  if(join&&round?.sleeveBends)path=[...path,...round.sleeveBends];
  else if(Math.abs(last.x-landing.x)>.01&&Math.abs(last.y-landing.y)>.01){
    path=[...path,Math.abs(inv.mount!.normal.x)>.5?{x:last.x,y:landing.y}:{x:landing.x,y:last.y}];
  }
  const foot=deckPoint(landing,m.solids);
  foot.z+=.055;
  const geometry=trayRun(m,[...path,landing],start,foot,entry);
  const top=edge.clone();top.z=foot.z;
  const wall=[top,...(round?.sleeveWall??[]).map(b=>top.clone().lerp(edge,b.fraction)
    .addScaledVector(tangent,T.MathUtils.clamp(b.offsetCm/100,minOffset,maxOffset))),edge];
  geometry.points=compactPoints([...geometry.points,...wall,turn,under,end]);
  drop.top.z=foot.z;
  if(join&&round){
    const start=geometry.points.find((p,i)=>i>0&&p.distanceToSquared(join!)<1e-10);
    if(start)return {...geometry,roofPath:[...path,landing],conduit:{roof:[...path.slice(exitIndex),landing],wall,tangent,minOffset,maxOffset,id:round.id,radius:round.sleeveRadiusMm!/1000,start,stop:edge}};
  }
  return {...geometry,drop};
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
    if(b.anchor){
      const a=b.anchor;
      point.set(a.x/100+a.normal.x*(b.h/200+.01),-a.y/100+a.normal.y*(b.h/200+.01),a.bottom);
    }else point.z+=.35;
    return [b.id,point] as const;
  }));
}

export function earthRuns(d:Drawing,m:Scene,scan?:Crossing[]){
  const inv=m.inverters.find(v=>v.id===d.cableFit?.inverter);
  if(!inv||!d.structures?.length)return [];
  const frames=earthFrames(d);
  const contacts=earthPoints(d,m,frames);
  const anchors=contacts.map(q=>({x:q.x*100,y:-q.y*100}));
  const terminal=cabinetPoint(inv,new T.Vector3(inv.size.width*.004,-inv.size.depth*.005,.315));
  const runs:Run[]=earthLinks(d).map(({feed,index:i})=>{
    const a=anchors[i],b=anchors[i+1];
    const end=contacts[i+1]??terminal;
    const dest=b??{x:end.x*100,y:-end.y*100};
    const route=d.cableFit?.routes?.find(r=>r.feed===feed);
    const tray=d.cableTrays?.find(t=>t.id===route?.trayId);
    const slot=tray?earthSlots(d,tray.id).findIndex(r=>r.feed===feed):0;
    const offset=tray?((tray.members.length+1)/2+Math.floor(slot/2))*3*(slot%2?-1:1):0;
    const lane=tray?offsetPath(trayPoints(tray),offset):[];
    if(route?.reverse)lane.reverse();
    const prefix=tray?[...route?.points??[]]:[];
    if(tray&&lane.length){
      const q=lane[0],p=prefix.at(-1)??a;
      if(p.x!==q.x&&p.y!==q.y)prefix.push(lane[1].x===q.x?{x:q.x,y:p.y}:{x:p.x,y:q.y});
    }
    const entry=tray?{tray,slot:tray.members.length+slot,earthIndex:prefix.length+1}:undefined;
    const via=tray?[...prefix,...lane]:route?.points??((!b&&inv.mount)||dest.x===a.x||dest.y===a.y?[]:[{x:dest.x,y:a.y}]);
    const path=[a,...via,dest];
    const geometry=!b&&inv.mount?wallEnd(d,m,[a,...(tray||route?.points?via:[])],contacts[i],end,inv,entry):trayRun(m,path,contacts[i],end,entry);
    return {...geometry,feed,feedName:'Earth · '+frames[i].name+' → '+(frames[i+1]?.name??inv.name),
      id:feed,path,plan:path,pole:'positive',color:cableInk(d,'feed/'+feed,'#00bc62'),
      stripeColor:(cableSpec(d,'feed/'+feed)?.color??'Green / yellow')==='Green / yellow'?'#ffea14':undefined};
  });
  return routePassages(d,m,runs,scan);
}

// Keep trunk runs out of the string bend picker. Each combined output is drawn once.
export function trunks(d:Drawing,m:Scene,only:string,scan?:Crossing[]):Run[]{
  const boxes=cabinetTerminals(d,m);
  const selected=d.strings.find(s=>s.id===only);
  const runs=cabinetPaths(d).flatMap(r=>{
    if(only&&(!selected||r.ac||outputId(selected,d.engineering)!==r.feed))return [];
    const inv=m.inverters.find(v=>v.id===r.inverter);
    const port=(id:string,p:Point)=>{
      const terminal=boxes.get(id);
      if(!r.ac||!terminal)return terminal;
      return new T.Vector3(p.x/100,-p.y/100,terminal.z);
    };
    const box=port(r.cabinet,r.points[r.points.length-1]);
    const source=port(r.inverter,r.points[0]);
    if(!box||(!inv&&!source))return [];
    const end=source??cabinetPoint(inv!,new T.Vector3((r.earth?.28:r.ac?.395:-.395)*inv!.size.width/100,0,.38));
    const path=r.points;
    const buried=r.spec?.containment==='Underground sleeve';
    const level=m.solids[0].base-(r.spec?.depthCm??0)/100;
    const below=(p:T.Vector3)=>p.clone().setZ(level);
    const sections=buried?path.map(p=>new T.Vector3(p.x/100,-p.y/100,level)):[];
    const geometry=buried?{tray:true,sections,points:compactPoints([end,below(end),...sections,below(box),box])}:inv?.mount?wallEnd(d,m,(r.ac?[...path].reverse():path).slice(0,-1),box,end,inv):trayRun(m,path,r.ac?end:box,r.ac?box:end);
    if(!buried&&inv?.mount&&r.ac)geometry.points.reverse();
    const key='feed/'+r.feed;
    const split=!r.ac&&(cableSpec(d,key+'/positive')?.color||cableSpec(d,key+'/negative')?.color);
    return [{...geometry,containment:!!r.spec?.containment,radiusM:r.spec?.diameter?r.spec.diameter/2000:undefined,stripeColor:r.earth?'#ffea14':split?cableInk(d,key+'/negative','#101113'):undefined,feed:r.feed,feedName:r.label,id:r.feed,path,plan:path,pole:'positive' as const,color:r.earth?'#009952':r.ac?'#bd99ff':split?cableInk(d,key+'/positive','#ef4444'):'#44dbc7'}];
  });
  return routePassages(d,m,runs,scan);
}

export function discoverPassages(d:Drawing,m:Scene){
  const choices:Crossing[]=[];
  siteRuns(d,m,'',choices);
  trunks(d,m,'',choices);
  earthRuns(d,m,choices);
  return [...new Map(choices.map(c=>[c.key,c])).values()];
}

export function siteRuns(d:Drawing,m:Scene,only='',scan?:Crossing[],leads?:Set<string>){
  const boxes=cabinetTerminals(d,m);
  const panels=new Map(d.panels.map(p=>[p.id,p]));
  const faces=new Map(m.panels.map(p=>[p.id,p]));
  const devices=new Map(m.inverters.map(inv=>[inv.id,{inv,inputs:sockets(d,inv.id)}]));
  const shared=new Map(d.cableTrays?.flatMap(tray=>tray.members.map((m,slot)=>[trayKey(m),{tray,slot}] as const)));
  const runs:Run[]=[];
  const frames=new Map(d.structures?.map(s=>[s.id,s]));
  const local=(p:Panel,q:Point)=>{
    const f=frames.get(p.structureId??'');
    return f?.rotationDeg?turn(q,middle(f),-f.rotationDeg):q;
  };
  const on=(p:Panel,q:Point)=>underside(p,faces.get(p.id)!,local(p,q));
  d.strings.forEach((s,i)=>{
    if(only&&s.id!==only||leads&&!leads.has(s.id))return;
    const color=wireColor(i);
    for(let j=1;!leads&&j<s.panels.length;j++){
      const a=panels.get(s.panels[j-1]),b=panels.get(s.panels[j]);
      if(!a||!b)continue;
      const route=planRoute(d,s,a,b,j-1);
      const from=on(a,route[0]),to=on(b,route.at(-1)!);
      const points=route.map((q,k)=>k===0?from:k===route.length-1?to:
        near(a,local(a,q))?on(a,q):near(b,local(b,q))?on(b,q):new T.Vector3(q.x/100,-q.y/100,(from.z+to.z)/2));
      // Preserve jumpers within a frame on one roof. Route level changes via the wall.
      const crossing=(a.structureId&&b.structureId&&a.structureId!==b.structureId)||followsDifferentDecks(m.solids,route);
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
      const to=cabinetPoint(inv,socketPosition(inputs.length,row,pole,inv.size));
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
        const y=frames.get(p.structureId??'')?.rotationDeg?route[2].y:p.y+(south?h+6:-6);
        const x=+(100*(inv.center.x+(right?-1:1)*(.55+(count-1-reach)*pitch))).toFixed(4);
        if(!p.landscape)path.push(route[1]);
        path.push({x:path.at(-1)!.x,y},{x,y});
      }
      const end=entry??{x:path.at(-1)!.x,y:port.y};
      if(inv.mount){
        // Schematic port offsets belong to the 2D symbol. Keep all user bends.
        const bends=custom?.length?[route[0],...custom]:[route[0]];
        const bundle=shared.get(s.id+'/'+pole);
        const member=bundle?.tray.members[bundle.slot];
        // Remove only the 2D symbol's generated exit elbow at the end of a tray.
        if(bundle&&member&&custom?.length===member.at+trayPoints(bundle.tray).length+1)bends.pop();
        const {landing}=facade(d,m,inv,to,bends.at(-1)!);
        const last=bends.at(-1)!;
        const corner=Math.abs(inv.mount.normal.x)>.5?{x:last.x,y:landing.y}:{x:landing.x,y:last.y};
        if(Math.hypot(corner.x-last.x,corner.y-last.y)>.01)bends.push(corner);
        const geometry=wallEnd(d,m,bends,from,to,inv,bundle);
        runs.push({...geometry,color,plan:route,path:'roofPath' in geometry?[...geometry.roofPath,port]:[...bends,landing,port],id:s.id,pole,syntheticEntry:true});
        continue;
      }
      const geometry=p.structureId||followsDifferentDecks(m.solids,[...path,{x:to.x*100,y:-to.y*100}])?
        trayRun(m,[...path,{x:end.x,y:-approach*100},{x:to.x*100,y:-approach*100},{x:to.x*100,y:-to.y*100}],from,to,shared.get(s.id+'/'+pole)):
        directLead(path,from,to,approach,inv.center.z+(pole==='positive'?.155:.095),p,faces.get(p.id)!);
      path.push(end,port);
      runs.push({...geometry,color,plan:route,path,id:s.id,pole,syntheticEntry:!!custom?.length&&!entry});
    }
  });
  for(const r of runs){
    const key=r.id+'/'+(r.link?r.link.from+'/'+r.link.to:r.pole);
    r.color=cableInk(d,key,r.color);
    if(cableSpec(d,key)?.color==='Green / yellow')r.stripeColor='#ffea14';
  }
  return routePassages(d,m,runs,scan);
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
  function place(index:number,mid:T.Vector3,dir:T.Vector3,length:number,shared?:Pick<CableTray,'widthMm'|'heightMm'>,wallAxis?:T.Vector3){
    const bearing=wallAxis??dir;
    across.set(-bearing.y,bearing.x,0).normalize();
    if(!across.lengthSq())across.set(1,0,0);
    up.crossVectors(dir,across).normalize();
    const w=shared?shared.widthMm/88:1,h=shared?shared.heightMm/42:1;
    const origin=shared?mid.clone().addScaledVector(up,.023*(h-1)):mid;
    matrix.makeBasis(across,up,dir).scale(new T.Vector3(w,h,length+.006)).setPosition(origin);
    mesh.setMatrixAt(index,matrix);
  }
  return {mesh,place};
}

// At a vertical leg, face the open channel out from the facade. Use the
// adjoining roof run so the tray width continues around the corner.
function wallBearing(leg:T.Vector3[],i:number,dir:T.Vector3){
  if(Math.abs(dir.z)<.999)return;
  const k=dir.z<0?i-1:i+1;
  if(k>0&&k<leg.length)return leg[k].clone().sub(leg[k-1]);
}

// Share transform and colour buffers with the hidden-line pass. Tray wiring
// behind a cabinet or module is dimmed more than the usual panel jumpers.
function earthStripes(){
  const geo=new T.CylinderGeometry(1,1,1,8,1,true);
  const index=Array.from(geo.index!.array);
  geo.setIndex(index.filter((_,i)=>Math.floor(i/6)%4<2));
  return geo;
}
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
  let stripe:ReturnType<typeof pair>|undefined;
  const joints=pair(new T.SphereGeometry(1,8,6));
  const channel=tray?trayMesh(size):undefined;
  let turns:ReturnType<typeof trayChannel>|undefined;
  if(channel)group.add(channel.mesh);
  const axis=new T.Vector3(0,1,0),rotation=new T.Quaternion(),matrix=new T.Matrix4();
  const defaultRadius=tray?.013:.019;
  return (runs:Run[])=>{
    let lines=0,dots=0,channels=0,bands=0;
    const built=new Set<string>();
    const drops=new Set<string>();
    const pipes=new Set<string>();
    for(const {points,color,shared,bundled,sleeved,stripeColor,drop,conduit,containment,radiusM} of runs){
      const radius=radiusM??defaultRadius;
      const first=conduit?points.indexOf(conduit.start):-1;
      const last=conduit?points.indexOf(conduit.stop):-1;
      const duplicate=conduit&&pipes.has(conduit.id);
      if(conduit)pipes.add(conduit.id);
      if(channel&&drop&&!drops.has(drop.id)){
        const delta=drop.bottom.clone().sub(drop.top),length=delta.length();
        if(length>.001){
          drops.add(drop.id);
          channel.place(channels++,drop.top.clone().lerp(drop.bottom,.5),delta.normalize(),length,drop,
            drop.normal.clone().multiplyScalar(-Math.sign(delta.z)));
        }
      }
      if(shared&&channel&&!built.has(shared.tray.id)){
        built.add(shared.tray.id);
        if(shared.stepped){
          for(const leg of shared.legs)for(let i=1;i<leg.length;i++){
            const a=leg[i-1],b=leg[i],direction=b.clone().sub(a),length=direction.length();
            if(length>1e-6)channel.place(channels++,a.clone().lerp(b,.5),direction.normalize(),length,shared.tray,wallBearing(leg,i,direction));
          }
        }else if(shared.center.length>2){
          // At most 100 trays with 61 sections each. Allocate on first use only.
          turns??=trayChannel(group,Math.min(size,6100));
          turns.sweep(shared.tray,shared.center);
        }
        else{
          const [a,b]=shared.center,direction=b.clone().sub(a),length=direction.length();
          channel.place(channels++,a.clone().lerp(b,.5),direction.normalize(),length,shared.tray);
        }
      }
      const ink=new T.Color(color);
      for(const [i,b] of points.entries()){
        const end=!i||i===points.length-1;
        const pipe=conduit&&first>=0&&i>=first&&i<=last?conduit:undefined;
        if(pipe&&duplicate&&i>first)continue;
        const jacket=pipe?new T.Color('#a7bac8'):ink;
        const r=pipe?.radius??sleeved?.get(b)??(end?(tray?.025:.036):radius);
        joints.mesh.setMatrixAt(dots,matrix.makeScale(r,r,r).setPosition(b));
        joints.mesh.setColorAt(dots++,jacket);
        if(!i)continue;
        const a=points[i-1],delta=b.clone().sub(a),length=delta.length();
        if(length<1e-5)continue;
        rotation.setFromUnitVectors(axis,delta.normalize());
        const mid=a.clone().lerp(b,.5);
        const inside=pipe&&i>first;
        const size=inside?pipe.radius:sleeved?.get(b)??sleeved?.get(a)??radius;
        const inDrop=drop&&Math.abs(delta.z)>.99999&&(b===drop.lane||a===drop.lane);
        if(channel&&!containment&&!pipe&&!inDrop&&!bundled?.has(b)&&!sleeved?.has(a)&&!sleeved?.has(b))channel.place(channels++,mid,delta,length,undefined,wallBearing(points,i,delta));
        tubes.mesh.setMatrixAt(lines,matrix.compose(mid,rotation,new T.Vector3(size,length,size)));
        tubes.mesh.setColorAt(lines++,inside?jacket:ink);
        if(stripeColor&&!inside){
          stripe??=pair(earthStripes());
          // Opposite stripes stay visible from either side.
          const wide=size*1.06;
          stripe.mesh.setMatrixAt(bands,matrix.compose(mid,rotation,new T.Vector3(wide,length,wide)));
          stripe.mesh.setColorAt(bands++,new T.Color(stripeColor));
        }
      }
    }
    if(channel){channel.mesh.count=channels;channel.mesh.instanceMatrix.needsUpdate=true;}
    turns?.finish();
    stripe?.update(bands);tubes.update(lines);joints.update(dots);
  };
}

// Wiring is a display layer, excluded from solar calculations and shadow casting.
export function siteWiring(d:Drawing,m:Scene,only=''){
  const group=new T.Group();
  const runs=siteRuns(d,m,only);
  const symbols=new T.Group();
  group.add(symbols);
  function renderOptimizers(next:Drawing,scene:Scene){
    for(const child of symbols.children as T.Mesh<T.BufferGeometry,T.Material>[]){
      child.geometry.dispose();child.material.dispose();
      if(child instanceof T.InstancedMesh)child.dispose();
    }
    symbols.clear();
    if(!next.strings.some(s=>s.optimizers))return;
    const paths=optimizerPaths(next.strings,new Map(scene.panels.map(p=>[p.id,new T.Vector3(p.center.x,p.center.y,p.center.z+.09)])),only);
    if(!paths.nodes.length)return;
    const markers=new T.InstancedMesh(new T.BoxGeometry(.42,.28,.09),new T.MeshBasicMaterial({color:0xffbb39}),paths.nodes.length);
    paths.nodes.forEach(({point},i)=>markers.setMatrixAt(i,new T.Matrix4().makeTranslation(point.x,point.y,point.z)));
    symbols.add(markers);
    for(const [index,links] of [paths.inputs,paths.outputs].entries())if(links.length)
      symbols.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(links.flat()),new T.LineBasicMaterial({color:index?0xffbb39:0x48f9ed})));
  }
  function layer(tray:boolean){
    let capacity=0,paint:ReturnType<typeof wireLayer>|undefined;
    const root=new T.Group();
    group.add(root);
    return (all:Run[])=>{
      const list=all.filter(r=>r.tray===tray);
      const count=list.reduce((n,r)=>n+r.points.length+(r.shared?.stepped?r.shared.legs.reduce((s,leg)=>s+leg.length,0):0),0);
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
  const count=d.wallPassages?.filter(p=>p.sleeve).length??0;
  const sleeves=count?sleeveMesh(group,count):undefined;
  function render(next:Drawing,scene:Scene,list:Run[]){
    const all=[...list,...trunks(next,scene,only),...earthRuns(next,scene)];
    renderOptimizers(next,scene);
    links(list);trays(all);sleeves?.(next,scene,all);
  }
  render(d,m,runs);
  return {runs,object:group,update(next:Drawing,scene:Scene){
    const preview=siteRuns(next,scene,only);
    render(next,scene,preview);
  }};
}
