import type {Drawing} from '../model';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {boardAnchor} from '../../../../api/src/drawings/boardMount';
import {cabinetPaths} from '../../../../api/src/drawings/plan-geometry';
import {inverterCase} from '../../../../api/src/drawings/inverterCase';
import {locateMount,siteSolids,wallEdges} from '../../../../api/src/drawings/solar';

export type Slot={
  id:string; name:string; role:string; locked?:boolean; flush:boolean;
  wallId:string; edge:number; along:number; bottom:number; height:number; width:number; depth:number;
};
export const round=(x:number)=>Math.round(x*100)/100;
export const sameFace=(a:Slot,b:Slot)=>a.wallId===b.wallId&&a.edge===b.edge;
export const clearGap=(a:Slot,b:Slot)=>Math.abs(a.along-b.along)-(a.width+b.width)/2;
export const overlaps=(a:Slot,b:Slot)=>a.id!==b.id&&sameFace(a,b)&&clearGap(a,b)<-1e-5&&
  a.bottom+a.height>b.bottom+1e-5&&b.bottom+b.height>a.bottom+1e-5;

export function installation(d:Drawing){
  const solids=siteSolids(d.roof),grade=solids[0].base;
  const walls=solids.filter(s=>['Parapet','Deck','Roof face'].includes(s.kind));
  const items:Slot[]=[];
  for(const b of d.engineering?.boards??[]){
    const m=b.mount;
    if(m)items.push({...m,id:b.id,name:b.name,role:b.role??'AC board',locked:b.locked,bottom:m.top-m.height});
  }
  for(const i of d.inverters){
    const m=i.wallMount,at=m&&locateMount(solids,m,d.equipment);
    if(at&&m)items.push({id:i.id,name:inverterName(d,i.id),role:'Inverter',locked:i.locked,
      wallId:m.wallId,edge:m.edge,along:m.alongM*100,bottom:(at.base-grade+m.heightM)*100,
      ...inverterCase(d.equipment),flush:false});
  }
  return {walls,solids,grade,items};
}

export function mountIssue(d:Drawing,next:Drawing){
  if(d.inverters===next.inverters&&d.engineering?.boards===next.engineering?.boards&&d.roof===next.roof)return;
  const before=installation(d).items,after=installation(next).items;
  for(const a of before){
    const b=after.find(t=>t.id===a.id);
    if(a.locked&&(!b||!sameFace(a,b)||a.flush!==b.flush||(['along','width','depth','height','bottom'] as const)
      .some(k=>Math.abs(a[k]-b[k])>1e-5)))return 'Unlock '+a.name+' before changing its mounting.';
  }
  for(const a of after){
    const b=after.find(t=>overlaps(a,t));
    if(b&&!before.some(v=>v.id===a.id&&before.some(w=>w.id===b.id&&overlaps(v,w))))
      return a.name+' overlaps '+b.name+'. Adjust the gap or height.';
  }
}
export function lockEquipment(d:Drawing,ids:string[],locked:boolean){
  const e=d.engineering;
  return {...d,inverters:d.inverters.map(i=>ids.includes(i.id)?{...i,locked}:i),
    engineering:e?.boards?.some(b=>ids.includes(b.id))?{...e,revision:e.revision+1,
      boards:e.boards.map(b=>ids.includes(b.id)?{...b,locked}:b)}:e};
}
export type Shift={along:number;up:number};
export type Draft={drawing:Drawing;items:Slot[];error?:string};
export function reposition(d:Drawing,shifts:Map<string,Shift>):Draft{
  const {solids,grade,items}=installation(d);
  let error:string|undefined;
  const moved=items.map(a=>{
    const delta=shifts.get(a.id);
    if(!delta)return a;
    if(a.locked)error='Unlock '+a.name+' first.';
    return {...a,along:a.along+delta.along,bottom:a.bottom+delta.up};
  });
  const byId=new Map(moved.filter(a=>shifts.has(a.id)).map(a=>[a.id,a]));
  const invalid='Keep the full case inside the wall face.';
  for(const a of byId.values()){
    const b=moved.find(t=>overlaps(a,t));
    if(b)error??=a.name+' overlaps '+b.name;
  }
  const inverters=d.inverters.map(i=>{
    const a=byId.get(i.id);
    if(!a||!i.wallMount)return i;
    const wallMount={...i.wallMount,alongM:a.along/100};
    const at=locateMount(solids,wallMount,d.equipment);
    if(!at){error??=invalid;return i;}
    wallMount.heightM=Math.round((a.bottom/100+grade-at.base)*1e8)/1e8;
    if(wallMount.heightM<.1||wallMount.heightM>at.maxHeight+1e-7)error??=invalid;
    return {...i,wallMount,x:at.x,y:at.y};
  });
  const e=d.engineering;
  const boards=e?.boards?.map(b=>{
    const a=byId.get(b.id);
    if(!a||!b.mount)return b;
    const mount={...b.mount,top:a.bottom+a.height,along:a.along};
    const at=boardAnchor(solids,mount);
    if(!at?.fits)error??=invalid;
    return at?{...b,mount,position:{x:at.x-a.width/2,y:at.y-a.depth/2}}:b;
  });
  // Manual bends remain fixed to the site, except a run carried by both ends together.
  let runs=e?.runs;
  if(runs?.length&&shifts.size>1){
    const feeds=cabinetPaths(d);
    runs=runs.map(r=>{
      const f=feeds.find(p=>p.feed===r.feed);
      if(!f)return r;
      const a=byId.get(f.inverter),b=byId.get(f.cabinet);
      if(!a||!b||!sameFace(a,b))return r;
      const dx=shifts.get(a.id)!.along;
      if(!dx||Math.abs(dx-shifts.get(b.id)!.along)>1e-6)return r;
      const edge=wallEdges(solids.find(s=>s.id===a.wallId)!)[a.edge];
      return {...r,points:r.points.map(p=>({x:p.x+dx*(edge.b.x-edge.a.x)/edge.length,y:p.y-dx*(edge.b.y-edge.a.y)/edge.length}))};
    });
  }
  const engineering=e&&boards?.some(b=>byId.has(b.id))?{...e,boards,runs,revision:e.revision+1}:e;
  return {drawing:{...d,inverters,engineering},items:moved,error};
}

export function slide(d:Drawing,ids:string[],delta:Shift,snap:boolean,vertical=false){
  const {items,walls}=installation(d);
  const moving=items.filter(a=>ids.includes(a.id)),first=moving.find(a=>a.id===ids[0]);
  if(!first||moving.length!==ids.length||moving.some(a=>!sameFace(a,first)))return;
  const length=wallEdges(walls.find(w=>w.id===first.wallId)!)[first.edge].length*100;
  const margin=(a:Slot)=>a.role==='Inverter'?45:a.width/2;
  const left=Math.min(...moving.map(a=>a.along-margin(a))),right=Math.min(...moving.map(a=>length-a.along-margin(a)));
  let {along,up}=delta;
  if(snap){
    along=Math.round(along);up=Math.round(up);
    const targets=[length/2-first.along];
    for(const a of items.filter(a=>!ids.includes(a.id)&&sameFace(a,first))){
      if(vertical&&Math.abs(delta.up)>.5)for(const k of [1,0,.5]){
        const align=a.bottom-first.bottom+(a.height-first.height)*k;
        if(Math.abs(align-up)<3){up=align;break;}
      }
      for(const sign of [-1,1])targets.push(a.along-first.along+sign*((a.width+first.width)/2+(d.engineering?.boardDefaults?.gap??60)));
    }
    const near=targets.find(x=>Math.abs(x-along)<3);
    if(near!=null&&Math.abs(along)>.01)along=near;
  }
  along=Math.max(-left,Math.min(right,along));
  return reposition(d,new Map(ids.map(id=>[id,{along,up}])));
}
