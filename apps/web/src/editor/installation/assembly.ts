import type {Drawing} from '../model';
import type {WallPick} from '../electrical/cabinets';
import {installation,overlaps,round,Slot} from './geometry';
import {faceDirection,oppositeFace,endGaps} from './endGaps';
import {inverterCase} from '../../../../api/src/drawings/inverterCase';
import {inverterName} from '../../../../api/src/drawings/inverterName';
import {boardDefaults,alignBoards} from '../../../../api/src/drawings/boardMount';
import {locateMount,wallEdges} from '../../../../api/src/drawings/solar';

export type Device=Pick<Slot,'id'|'role'|'name'|'locked'|'width'|'height'|'depth'|'flush'>;
export function devices(d:Drawing):Device[]{
  const boards=(d.engineering?.boards??[]).map(b=>{
    const {width,height,depth,flush}=b.mount??d.engineering!.boardDefaults??boardDefaults;
    return {id:b.id,name:b.name,role:b.role??'AC board',locked:b.locked,width,height,depth,flush};
  });
  return [...d.inverters.map(i=>({id:i.id,name:inverterName(d,i.id),role:'Inverter',locked:i.locked,
    ...inverterCase(d.equipment),flush:false})),...boards];
}
export type Layout={side:'left'|'right'|'centre';offset:number;bottom:number;gap:number;align:'top'|'bottom'};
export type Preset={name:string;layout:Layout;parts:Omit<Device,'name'|'id'|'locked'>[]};
export function recall(parts:Preset['parts'],available:Device[]){
  const pool=available.filter(x=>!x.locked),row:Device[]=[],missing:string[]=[];
  for(const part of parts){
    const i=pool.findIndex(x=>x.role===part.role);
    if(i<0){missing.push(part.role);continue;}
    const [device]=pool.splice(i,1);
    row.push(part.role==='Inverter'?device:{...device,...part});
  }
  return {row,missing};
}
export function assembly(d:Drawing,hit:WallPick,row:Device[],layout:Layout){
  const {walls,solids,grade,items}=installation(d);
  const wall=walls.find(x=>x.id===hit.id)!;
  const edges=wallEdges(wall),face=edges[hit.edge],length=face.length*100;
  const base=(wall.base-grade)*100,ceiling=(Math.min(face.a.z,face.b.z)-wall.base)*100;
  const width=row.reduce((w,x)=>w+x.width,0)+Math.max(0,row.length-1)*layout.gap;
  const height=Math.max(0,...row.map(x=>x.height));
  const left=layout.side==='left'?layout.offset:layout.side==='right'?length-layout.offset-width:
    Math.max(0,Math.min(length-width,endGaps(face,0,layout.offset).left-width/2));
  const others=items.filter(x=>x.wallId===wall.id&&x.edge===hit.edge&&!row.some(y=>x.id===y.id));
  const errors=new Map<string,string>();
  let cursor=left;
  const slots:Slot[]=row.map(x=>{
    const centre=cursor+x.width/2;
    cursor+=x.width+layout.gap;
    const along=faceDirection(face)>0?centre:length-centre;
    const bottom=base+layout.bottom+(layout.align==='top'?height-x.height:0);
    const back=x.flush&&oppositeFace(edges,face,x.width,along);
    if(x.role==='Inverter'&&hit.edge>=60)errors.set(x.id,'Choose a face within the first 60 wall segments for this inverter.');
    else if(x.locked)errors.set(x.id,'Unlock '+x.name+' first.');
    else if(Math.min(x.width,x.height,x.depth)<.1||Math.max(x.width,x.height,x.depth,bottom+x.height)>10000)
      errors.set(x.id,'Check dimensions for '+x.name+'.');
    else if(back&&x.depth>back.thickness+1e-5)errors.set(x.id,x.name+' is deeper than this wall ('+round(back.thickness)+' cm).');
    return {...x,along,bottom,wallId:wall.id,edge:hit.edge};
  });
  for(const x of slots){
    const overlap=[...others,...slots].find(y=>overlaps(x,y));
    if(overlap)errors.set(x.id,x.name+' overlaps '+overlap.name+'.');
  }
  const slot=(id:string)=>slots.find(s=>s.id===id);
  const inverters=d.inverters.map(i=>{
    const x=slot(i.id);
    if(!x)return i;
    const wallMount={wallId:wall.id,edge:hit.edge,alongM:x.along/100,heightM:1};
    const at=locateMount(solids,wallMount,d.equipment);
    if(at)wallMount.heightM=Math.round((x.bottom/100+grade-at.base)*1e8)/1e8;
    if(!at||wallMount.heightM<.1||wallMount.heightM>at.maxHeight+1e-7||Math.max(Math.abs(at.x),Math.abs(at.y))>10000){
      errors.set(i.id,x.name+' needs 2 cm at each end, 10 cm above its support and room for the case.');
      return i;
    }
    return {...i,wallMount,x:at.x,y:at.y};
  });
  let engineering=d.engineering;
  if(engineering?.boards?.some(b=>slot(b.id))){
    const boards=engineering.boards.map(b=>{
      const x=slot(b.id);
      if(!x)return b;
      const {wallId,edge,along,width,height,depth,flush}=x;
      return {...b,mount:{wallId,edge,along,width,height,depth,flush,gap:layout.gap,top:x.bottom+height}};
    });
    try{engineering=alignBoards(d.roof,{...engineering,boards,revision:engineering.revision+1});}
    catch(e){errors.set('board',(e as Error).message);}
  }
  const right=length-width-left,top=ceiling-height-layout.bottom;
  if(Math.min(left,right,top,layout.bottom)<-1e-5)errors.set('fit','Keep the full row inside the wall.');
  if(layout.gap<0||layout.gap>10000)errors.set('gap','Enter a gap between 0 and 10,000 cm.');
  return {length,base,ceiling,width,height,left,right,top,face,slots,others,errors,next:{...d,inverters,engineering}};
}
