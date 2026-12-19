import {acFeed,inputCount,outputId} from './topology';
type Drawing=ReturnType<typeof import('./validation').validateSave>['drawing'];
type Point={x:number;y:number};
type Panel=Drawing['panels'][number];
type Circuit=Drawing['strings'][number];
type Dimension=NonNullable<Drawing['dimensions']>[number];
type Pole='positive'|'negative';
export function dimensions(p:Pick<Panel,'landscape'|'footprint'>){
  const w=(p.footprint?.widthMm??1000)/10,h=(p.footprint?.heightMm??2000)/10;
  return p.landscape?{w:h,h:w}:{w,h};
}
export function terminal(p:Panel,pole:Pole) {
  const {w,h}=dimensions(p);
  const right=(pole==='positive')!==!!p.flipped;
  return {x:p.x+(p.landscape?w/2:right?w-21:21),y:p.y+(p.landscape?(right?h-20:20):h/2)};
}
export function sockets(d:Drawing,id:string){
  return Array.from({length:d.equipment?.trackers??2},(_,i)=>i+1).flatMap(mppt=>{
    const count=inputCount(d,id,mppt);
    return Array.from({length:count},(_,index)=>({mppt,slot:index+1,count}));
  });
}
export function port(p:Point,row:number,pole:Pole) {
  return {x:p.x+(pole==='positive'?83:17),y:p.y+43+32*row};
}
// Offset long jumpers so they do not obscure intervening module contacts.
export function jumper(p:Panel,q:Panel,index=0) {
  const a=terminal(p,'positive'),b=terminal(q,'negative');
  if(Math.abs(a.x-b.x)<90&&Math.abs(a.y-b.y)<90)return [a,{x:b.x,y:a.y},b];
  // Adjacent reverse-row links need alternating lanes so no two share a segment.
  const lane=index%2?-1:1;
  if(Math.abs(p.y-q.y)>1&&Math.abs(p.x-q.x)<1){
    const y=(a.y+b.y)/2;
    return [a,{x:a.x,y},{x:b.x,y},b];
  }
  if(!p.landscape){
    const y=a.y+lane*Math.min(52,dimensions(p).h*.3);
    return [a,{x:a.x,y},{x:b.x,y},b];
  }
  const x=a.x+lane*Math.min(52,dimensions(p).w*.3);
  return [a,{x,y:a.y},{x,y:b.y},b];
}

export function lead(d:Drawing,s:Circuit,pole:Pole) {
  const inv=d.inverters.find(i=>i.id===s.inverter);
  const p=d.panels.find(p=>p.id===s.panels[pole==='positive'?s.panels.length-1:0]);
  if(!inv||!p)return [];
  const inputs=sockets(d,inv.id);
  const lane=Math.max(0,inputs.findIndex(i=>i.mppt===s.mppt&&i.slot===(s.port??1)));
  const bottom=inv.y+Math.max(96,32+inputs.length*32);
  const from=terminal(p,pole),to=port(inv,lane,pole);
  const box=combinerLead(d,s,pole,from);
  if(box)return box;
  const bends=s[pole];
  if(bends?.length)return [from,...bends,to];
  const x=inv.x-(pole==='positive'?22:38)-(lane+1)*14;
  const y=from.y+(pole==='positive'?1:-1)*(dimensions(p).h/2+8);
  // Approach the positive socket from the outside of the inverter, clear of the negative socket.
  if(pole==='positive'){
    const entry=inv.x+118+12*(lane+1);
    const bypass=y>=inv.y-8&&y<=bottom+7?inv.y-24-(lane+1)*14:y;
    return [from,{x:from.x,y:bypass},{x:entry,y:bypass},{x:entry,y:to.y},to];
  }
  const bypass=y>=inv.y-8&&y<=bottom+7?bottom+10+(lane+1)*14:y;
  // Take the negative lead out beside the panel instead of across its sequence and START labels.
  const edge=p.flipped?p.x+dimensions(p).w+5:p.x-5;
  const exit=p.landscape?[{x:from.x,y:bypass}]:[{x:edge,y:from.y},{x:edge,y:bypass}];
  return [from,...exit,{x,y:bypass},{x,y:to.y},to];
}


// Plan symbols use centimetres. Cabinet runs are centre lines, separate
// from the per-pole string leads and independent of SLD annotations.
export const cabinetWidth=148;
export const cabinetHeight=(ways:number)=>Math.max(98,52+ways*16);
export function cabinetPort(p:Point,ways:number,way:number){
  return {x:p.x,y:p.y+40+(cabinetHeight(ways)-48)*(way-.5)/ways};
}
export function cabinets(d:Drawing){
  const dc=(d.engineering?.combiners??[]).flatMap(b=>b.position?[{...b.position,id:b.id,name:b.name,w: cabinetWidth,
    h:cabinetHeight(b.inputs),ways:b.inputs,ac:false}]:[]);
  return [...dc,...(d.engineering?.boards??[]).map(b=>({...b.position,id:b.id,name:b.name,w:cabinetWidth,
    h:cabinetHeight(b.ways),ways:b.ways,ac:true}))];
}
export function combinerLead(d:Drawing,s:Circuit,pole:Pole,from:Point){
  if(!s.combiner)return;
  const b=d.engineering?.combiners.find(b=>b.id===s.combiner!.id);
  if(!b?.position)return;
  const to=cabinetPort(b.position,b.inputs,s.combiner.input);
  const side=pole==='positive'?1:-1;
  to.y+=side*3.5;
  if(s[pole]?.length)return [from,...s[pole]!,to];
  const x=to.x-16-6*s.combiner.input+side*3;
  return [from,{x,y:from.y},{x,y:to.y},to];
}

export type CabinetRun={feed:string;inverter:string;cabinet:string;label:string;ac:boolean;points:Point[];metres:number};
export function cabinetPaths(d:Drawing,card?:{
  dc:(inv:Drawing['inverters'][number],count:number,row:number)=>Point;
  ac:(inv:Drawing['inverters'][number],count:number,left:boolean)=>Point;
}){
  const routes:CabinetRun[]=[];
  const e=d.engineering;
  if(!e)return routes;
  function add(feed:string,inverter:string,cabinet:string,label:string,ac:boolean,a:Point,b:Point){
    const x=(a.x+b.x)/2;
    const via=e!.runs?.find(r=>r.feed===feed)?.points??[{x,y:a.y},{x,y:b.y}];
    const points=[a,...via,b];
    const metres=points.reduce((n,v,i)=>i?n+Math.hypot(v.x-points[i-1].x,v.y-points[i-1].y):0,0)/100;
    routes.push({feed,inverter,cabinet,label,ac,points,metres});
  }
  for(const b of e.boards??[])for(const f of b.inlets){
    const i=d.inverters.findIndex(v=>v.id===f.inverter);
    const inv=d.inverters[i];
    if(!inv)continue;
    const left=b.position.x+cabinetWidth/2<inv.x+50;
    const a=card?.ac(inv,sockets(d,inv.id).length,left)??{x:inv.x+(left?0:100),y:inv.y+16};
    const end=cabinetPort(b.position,b.ways,f.way);
    if(left)end.x+=cabinetWidth;
    add(acFeed(b.id,inv.id),inv.id,b.id,'INV-'+(i+1)+' → '+b.name+' · Way '+f.way,true,a,end);
  }
  for(const s of d.strings){
    if(!s.combiner)continue;
    const b=e.combiners.find(b=>b.id===s.combiner!.id),feed=outputId(s,e);
    if(!b?.position||!feed||routes.some(r=>r.feed===feed))continue;
    const index=d.inverters.findIndex(v=>v.id===s.inverter),inv=d.inverters[index];
    if(!inv)continue;
    const slots=sockets(d,inv.id),row=slots.findIndex(t=>t.mppt===s.mppt&&t.slot===(s.port??1));
    if(row<0)continue;
    const y=b.mode==='Combined'?b.position.y+cabinetHeight(b.inputs)/2:cabinetPort(b.position,b.inputs,s.combiner.input).y;
    const end=card?.dc(inv,slots.length,row)??{x:inv.x+50,y:inv.y+43+32*row};
    add(feed,inv.id,b.id,b.name+(b.mode==='Combined'?' · Bus':' · Out '+s.combiner.input)+' → INV-'+(index+1)+' / MPPT '+s.mppt+' P'+(s.port??1),
      false,{x:b.position.x+cabinetWidth,y},end);
  }
  return routes;
}

export function outline(d:Drawing){
  const {width:x,height:y,boundary}=d.roof;
  return boundary??[{x:0,y:0},{x,y:0},{x,y},{x:0,y}];
}
function area(v:Point[]){
  return Math.abs(v.reduce((n,p,i)=>{const q=v[(i+1)%v.length];return n+p.x*q.y-p.y*q.x},0))/20000;
}

export function resolve(d:Drawing,m:Dimension){
  let broken=false;
  const pts=m.anchors.map(a=>{
    if(a.vertex===undefined)return a;
    const p=d.panels.find(p=>p.id===a.target);
    const s=d.structures?.find(s=>s.id===a.target);
    const box=s??(p?{...p,...dimensions(p)}:undefined);
    const line=d.linework?.find(l=>l.id===a.target);
    const shape=box?[{x:box.x,y:box.y},{x:box.x+box.w,y:box.y},{x:box.x+box.w,y:box.y+box.h},{x:box.x,y:box.y+box.h}]:
      !a.target?outline(d):line?.points??d.roof.regions?.find(r=>r.id===a.target)?.points;
    const v=shape?.[a.vertex];
    if(!v||!shape){broken=true;return a;}
    if(a.fraction==null)return v;
    const q=shape[a.vertex+1]??(line&&!line.closed?undefined:shape[0]);
    if(!q){broken=true;return a;}
    return {x:v.x+(q.x-v.x)*a.fraction,y:v.y+(q.y-v.y)*a.fraction};
  });
  const [a,b,c]=pts;
  const dist=m.axis?Math.abs(b[m.axis]-a[m.axis]):Math.hypot(a.x-b.x,a.y-b.y);
  if(m.axis==='x')pts[1]={x:b.x,y:a.y};
  if(m.axis==='y')pts[1]={x:a.x,y:b.y};
  const angle=c?Math.abs(Math.atan2(a.y-b.y,a.x-b.x)-Math.atan2(c.y-b.y,c.x-b.x))*180/Math.PI:0;
  const label=broken?'Broken anchor':m.kind==='Distance'?(dist/100).toFixed(2)+' m':m.kind==='Area'?area(pts).toFixed(2)+' m²':Math.min(angle,360-angle).toFixed(1)+'°';
  return {pts,label,broken,dist};
}

export function invalidDistanceLock(d:Drawing){
  return d.dimensions?.find(m=>{
    if(m.lockedCm==null)return false;
    if(m.kind!=='Distance'||m.anchors.some(a=>a.vertex==null)||m.anchors[0].target===m.anchors[1].target)return true;
    const result=resolve(d,m);
    return result.broken||Math.abs(m.lockedCm-result.dist)>.00001;
  });
}

