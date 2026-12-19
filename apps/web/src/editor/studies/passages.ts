import {Vector3} from 'three';
import {wallEdges,type Scene,type Solid} from '../../../../api/src/drawings/solar';
import {earthSlots,aligned,openingFrame,passageKey,roundM,type Opening,type Side,type WallPassage} from '../../../../api/src/drawings/passages';
import type {Drawing} from '../model';
import type {Run} from './siteWiring';
import {compactPoints} from './wallRoutes';

export type End='entry'|'exit';
export type Crossing={wall:Solid;sides:Side[];solids:Solid[];auto:WallPassage;value:WallPassage;saved:boolean;
  run:Run;key:string;label:string;start:Vector3;end:Vector3};
const vector=(p:{x:number;y:number;z:number})=>new Vector3(p.x,p.y,p.z);
const clamp=(n:number,high:number)=>Math.max(0,Math.min(high,n));
const along=(side:Side,p:Vector3)=>((p.x-side.a.x)*(side.b.x-side.a.x)+(p.y-side.a.y)*(side.b.y-side.a.y))/side.length;
const depth=(s:Side,p:Vector3)=>s.normal.x*(p.x-s.a.x)+s.normal.y*(p.y-s.a.y);
const at=(s:Side,u:number,z:number,offset=0)=>new Vector3(
  s.a.x+(s.b.x-s.a.x)*u/s.length+s.normal.x*offset,s.a.y+(s.b.y-s.a.y)*u/s.length+s.normal.y*offset,z);

export function frame(c:Crossing,o:Opening){
  return openingFrame(c.solids,c.wall,c.sides[o.edge],o.alongM);
}
export function pin(c:Crossing,o:Opening,offset=0){
  return at(c.sides[o.edge],o.alongM,frame(c,o).base+o.heightM,offset);
}
export function bounded(c:Crossing,o:Opening,alongM:number,heightM:number,holeMm=c.value.sleeve?.holeMm??0):Opening{
  const edge=c.sides[o.edge];
  const r=Math.ceil(holeMm/2)/1000;
  const next={...o,alongM:Math.max(r,clamp(roundM(alongM),Math.floor(edge.length*1000)/1000-r))};
  const max=frame(c,next).maxHeight;
  if(max<2*r||edge.length<2*r||max<.001)return o;
  return {...next,heightM:Math.max(r,Math.min(roundM(heightM),roundM(max-r)))};
}
export function sameOpening(c:Crossing,v:Crossing){
  const a=c.auto,b=v.auto;
  return a.wallId===b.wallId&&((a.entry.edge===b.entry.edge&&a.exit.edge===b.exit.edge)||
    (a.entry.edge===b.exit.edge&&a.exit.edge===b.entry.edge));
}
export function sharedMembers(d:Drawing,c:Crossing){
  const id=c.value.sleeve?.id;
  return id?d.wallPassages?.filter(p=>p.sleeve?.id===id)??[]:[];
}
// Assign each route independently. Reversed cables enter at the other end.
export function shareOpening(d:Drawing,c:Crossing,selected:Crossing[],p:WallPassage):Drawing{
  const sleeve=p.sleeve!;
  const remove=new Set([c.key,...sharedMembers(d,c).map(passageKey),...selected.map(v=>v.key)]);
  const others=(d.wallPassages??[]).filter(q=>!remove.has(passageKey(q)));
  const members=selected.map(v=>{
    const old=v.value.sleeve;
    const reverse=old?.id===sleeve.id?old.reverse!==sleeve.reverse:
      v.auto.entry.edge!==v.auto.exit.edge?v.auto.entry.edge!==c.auto.entry.edge:
      (v.end.z<v.start.z)!==(c.end.z<c.start.z);
    return {...v.auto,...aligned(p,reverse),sleeve:{...sleeve,reverse:reverse!==sleeve.reverse}};
  });
  return {...d,wallPassages:[...others,...members]};
}
export function withPassage(d:Drawing,c:Crossing,p?:WallPassage):Drawing{
  const id=c.value.sleeve?.id;
  if(id&&p?.sleeve){
    return {...d,wallPassages:d.wallPassages?.map(q=>q.sleeve?.id===id?
      {...q,...aligned(p,q.sleeve.reverse!==p.sleeve!.reverse),sleeve:{...p.sleeve!,reverse:q.sleeve.reverse}}:q)};
  }
  const list=(d.wallPassages??[]).filter(v=>passageKey(v)!==c.key&&(!id||v.sleeve?.id!==id));
  if(p)list.push(p);
  return {...d,wallPassages:list.length?list:undefined};
}

// A roof step runs inside its facade. A drawn wall has distinct near and far
// faces, joined through the wall. Leave both original cable terminals fixed.
export function through(c:Crossing,p:WallPassage,offset=0){
  const {entry:a,exit:b}=p;
  const same=a.edge===b.edge;
  const shift=(o:Opening,n:number)=>offset?bounded(c,o,o.alongM+n,o.heightM,0):o;
  const first=shift(a,offset),last=shift(b,same?offset:-offset);
  const entry=pin(c,first),exit=pin(c,last);
  const v1=pin(c,first,.045),v2=pin(c,last,.045);
  const top=v1.clone(),bottom=v2.clone();
  top.z=c.start.z;bottom.z=c.end.z;
  const innerA=same?pin(c,first,-.06):entry.clone().lerp(exit,.5);
  const innerB=same?pin(c,last,-.06):innerA.clone();
  innerA.z=entry.z;innerB.z=exit.z;
  const elbow=innerB.clone();elbow.z=innerA.z;
  return compactPoints([c.start,top,v1,entry,innerA,elbow,innerB,exit,v2,bottom,c.end]);
}

type Boundary={wall:Solid;sides:Side[]};
type Hit={boundary:Boundary;entry:Opening;exit:Opening;start:Vector3;end:Vector3;t:number};
function crossings(solids:Solid[],walls:Boundary[],a:Vector3,b:Vector3){
  const hits:Hit[]=[];
  const distance=Math.hypot(b.x-a.x,b.y-a.y);
  const vertical=distance<1e-6;
  for(const boundary of walls){
    const {wall,sides}=boundary;
    const opening=(s:Side,p:Vector3)=>{
      const alongM=clamp(roundM(along(s,p)),Math.floor(s.length*1000)/1000);
      const f=openingFrame(solids,wall,s,alongM);
      return {edge:s.edge,alongM,heightM:clamp(roundM(p.z-f.base),f.maxHeight)};
    };
    if(vertical){
      if(wall.kind==='Parapet'||Math.abs(a.z-b.z)<.04)continue;
      for(const s of sides){
        const off=depth(s,a),u=along(s,a);
        if(off<-.0001||off>.061||u<0||u>s.length)continue;
        const f=openingFrame(solids,wall,s,u);
        if(f.maxHeight<.01||Math.min(a.z,b.z)<f.base-.01||Math.max(a.z,b.z)>f.top+1||
          Math.min(a.z,b.z)>f.base+.2&&Math.max(a.z,b.z)<f.top-.05)continue;
        const entry=opening(s,a),exit=opening(s,b);
        if(Math.abs(entry.heightM-exit.heightM)<.01)continue;
        return [{boundary,entry,exit,start:a,end:b,t:0}];
      }
    }else if(wall.kind==='Parapet'){
      // Clip a cable segment against both sides, including oblique walls.
      const cuts:{t:number;side:Side;p:Vector3;inward:boolean}[]=[];
      for(const s of sides){
        const da=depth(s,a),db=depth(s,b);
        if(Math.abs(da-db)<1e-7)continue;
        const t=da/(da-db);
        if(t<-.016/distance||t>1+.016/distance)continue;
        const point=a.clone().lerp(b,t),u=along(s,point);
        if(u<0||u>s.length||point.z<wall.base-.001||point.z>wall.top[0].z)continue;
        cuts.push({t,side:s,p:point,inward:db<da});
      }
      cuts.sort((l,r)=>l.t-r.t);
      for(let i=1;i<cuts.length;i++){
        const l=cuts[i-1],r=cuts[i];
        if(!l.inward||r.inward||r.t-l.t<1e-6)continue;
        hits.push({boundary,entry:opening(l.side,l.p),exit:opening(r.side,r.p),start:l.p,end:r.p,t:l.t});
      }
    }
  }
  return hits.sort((a,b)=>a.t-b.t);
}

const segment=(a:Vector3,b:Vector3)=>a.toArray().join(',')+';'+b.toArray().join(',');
export function routePassages(d:Drawing,scene:Scene,runs:Run[],scan?:Crossing[]){
  if(!scan&&!d.wallPassages?.length)return runs;
  const {solids}=scene;
  const walls=solids.filter(s=>['Roof face','Deck','Parapet'].includes(s.kind)).map(wall=>({wall,sides:wallEdges(wall)}));
  const saved=new Map(d.wallPassages?.map(p=>[passageKey(p),p]));
  const active=new Set(d.wallPassages?.map(p=>p.owner));
  const seen=new Set<string>();
  const lanes=new Map<string,{start:number;bundle:{total:number}}>();
  const bundles=new Map<string,{total:number}>();
  for(const p of saved.values())if(p.sleeve){
    const bundle=bundles.get(p.sleeve.id)??{total:0};
    bundles.set(p.sleeve.id,bundle);
    lanes.set(passageKey(p),{start:bundle.total,bundle});
    const tray=d.cableTrays?.find(t=>'tray/'+t.id===p.owner);
    bundle.total+=tray?tray.members.length+earthSlots(d,tray.id).length:1;
  }
  for(const run of runs){
    const owner=run.feed?'feed/'+run.feed:run.id+'/'+(run.link?run.link.from+'/'+run.link.to:run.pole);
    const tray=run.shared,group=tray?'tray/'+tray.tray.id:'';
    if(!scan&&!active.has(owner)&&!active.has(group))continue;
    const replaced=new Map<string,Vector3[]>();
    function process(path:Vector3[],center:boolean,counters:Map<string,number>){
      const result=[path[0]];
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],shared=center||!!run.bundled?.has(b);
        const id=shared?group:owner;
        const via:Vector3[]=[];
        if(scan||active.has(id))for(const hit of crossings(solids,walls,a,b)){
          const {boundary:{wall,sides},entry,exit,start,end}=hit;
          const prefix=[id,wall.id,entry.edge,exit.edge].join('|'),occurrence=counters.get(prefix)??0;
          counters.set(prefix,occurrence+1);
          const auto={owner:id,wallId:wall.id,entry,exit,occurrence},key=passageKey(auto);
          const value=saved.get(key);
          const label=(shared?tray?.tray.name+' · ':'')+wall.name+' · '+sides[entry.edge].direction+(occurrence?' · '+(occurrence+1):'');
          const c:Crossing={wall,sides,solids,auto,value:value??auto,saved:!!value,run,key,label,start,end};
          if(scan&&(!shared||center)&&!seen.has(key)){seen.add(key);scan.push(c);}
          if(!value)continue;
          let lane=shared&&tray&&!center?(tray.slot-(tray.tray.members.length-1)/2)*.03:0;
          const slot=lanes.get(key);
          if(slot&&value.sleeve){
            const index=slot.start+(shared&&tray?(center?(tray.tray.members.length-1)/2:tray.slot):0);
            const reverse=value.sleeve.reverse&&entry.edge!==exit.edge;
            lane=(index-(slot.bundle.total-1)/2)*value.sleeve.sleeveMm*.00075/slot.bundle.total*(reverse?-1:1);
          }
          const points=through(c,value,lane);
          const added=points.slice(start===a?1:0,end===b?-1:undefined);
          if(value.sleeve){
            run.openings??=new Set();
            run.openings.add(key);
          }
          if(value.sleeve&&!center){
            run.sleeved??=new Map();
            const diameter=value.sleeve.sleeveMm/1000;
            const count=slot?.bundle.total??1;
            for(const q of added)run.sleeved.set(q,Math.min(.013,diameter*.3/count));
          }
          via.push(...added);
        }
        if(via.length){
          if(shared&&!center)via.forEach(q=>run.bundled?.add(q));
          if(!center)replaced.set(segment(a,b),via);
          result.push(...via);
        }
        result.push(b);
      }
      return result;
    }
    if(tray){
      const counts=new Map<string,number>();
      tray.legs=tray.legs.map(leg=>process(leg,true,counts));
      if(active.has(group))tray.stepped=true;
    }
    run.points=process(run.points,false,new Map());
    if(replaced.size&&run.legs)run.legs=run.legs.map(leg=>leg.flatMap((q,i)=>
      i?[...replaced.get(segment(leg[i-1],q))??[],q]:[q]));
  }
  return runs;
}
